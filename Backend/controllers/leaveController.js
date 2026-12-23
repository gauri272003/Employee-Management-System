/**
 * Leave management: apply, cancel, approve / reject, balance updates and emails
 */
const mongoose = require('mongoose');
const Leave = require('../models/Leave');
const Employee = require('../models/Employee');
const Holiday = require('../models/Holiday');
const { can } = require('../middleware/auth');
const { visibleEmployeeIds, isManagerOf } = require('../utils/access');
const { logActivity } = require('../utils/activity');
const { sendMail } = require('../utils/mailer');
const { dayKey, workingDaysBetween, isValidDayKey } = require('../utils/dates');

const TYPES = Leave.TYPES;
const go = (res, path, type, msg) => res.redirect(`${path}?${type}=${encodeURIComponent(msg)}`);

const fmt = (key) =>
  new Date(`${key}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

// Who should hear about a new request: the manager, else HR people
const approverEmails = async (employee) => {
  if (employee.manager) {
    const manager = await Employee.findOne({ _id: employee.manager, isDeleted: false, status: 'Active' });
    if (manager) return [manager.email];
  }
  const hr = await Employee.find({ role: { $in: ['hr', 'admin'] }, isDeleted: false, status: 'Active' }).select('email');
  const list = hr.map((h) => h.email);
  if (!list.length && process.env.ADMIN_EMAIL) list.push(process.env.ADMIN_EMAIL);
  return list;
};

// Can this user decide on this leave?
const canDecide = (user, leave) => {
  if (!leave.employee) return false;
  if (user.id && String(leave.employee._id) === String(user.id)) return false; // not your own
  if (can(user, 'viewAllEmployees')) return true; // HR / admin
  return user.role === 'manager' && isManagerOf(user, leave.employee);
};

/**
 * My leaves + apply form
 */
exports.myLeaves = async (req, res) => {
  try {
    const [employee, leaves, holidays] = await Promise.all([
      Employee.findById(req.user.id),
      Leave.find({ employee: req.user.id }).sort({ createdAt: -1 }),
      Holiday.find({ date: { $gte: dayKey() } }).sort({ date: 1 }).limit(5),
    ]);
    res.render('leaves', {
      title: 'My Leave',
      employee,
      leaves,
      holidays,
      types: TYPES,
      today: dayKey(),
      fmt,
      success: req.query.success,
      error: req.query.error,
      formData: {},
    });
  } catch (error) {
    console.error('Leaves Error:', error);
    res.status(500).render('error', { message: 'Error loading leave', error: error.message });
  }
};

/**
 * Apply for leave
 */
exports.apply = async (req, res) => {
  try {
    const { type, from, to, reason } = req.body;
    if (!TYPES[type]) return go(res, '/leaves', 'error', 'Choose a leave type');
    if (!isValidDayKey(from) || !isValidDayKey(to)) return go(res, '/leaves', 'error', 'Choose valid dates');
    if (to < from) return go(res, '/leaves', 'error', 'End date must be on or after start date');
    const earliest = dayKey(new Date(Date.now() - 30 * 864e5));
    if (from < earliest) return go(res, '/leaves', 'error', "Leave can't start more than 30 days ago");
    if (!String(reason || '').trim()) return go(res, '/leaves', 'error', 'Please give a reason');

    const holidays = (await Holiday.find({ date: { $gte: from, $lte: to } })).map((h) => h.date);
    const days = workingDaysBetween(from, to, holidays);
    if (days < 1) return go(res, '/leaves', 'error', 'Those dates are all weekends or holidays');

    const overlap = await Leave.exists({
      employee: req.user.id,
      status: { $in: ['pending', 'approved'] },
      from: { $lte: to },
      to: { $gte: from },
    });
    if (overlap) return go(res, '/leaves', 'error', 'You already have leave on some of those days');

    const employee = await Employee.findById(req.user.id);
    if (type !== 'unpaid') {
      // Days already waiting for approval also count against the balance
      const pending = await Leave.aggregate([
        { $match: { employee: employee._id, type, status: 'pending' } },
        { $group: { _id: null, days: { $sum: '$days' } } },
      ]);
      const available = (employee.leaveBalance[type] || 0) - (pending[0] ? pending[0].days : 0);
      if (days > available) {
        return go(res, '/leaves', 'error', `Not enough ${TYPES[type].toLowerCase()} left (${available} day(s) available)`);
      }
    }

    const leave = await Leave.create({ employee: employee._id, type, from, to, days, reason });
    await logActivity(req, 'applied', 'Leave', leave._id, `${TYPES[type]} ${from} to ${to} (${days} days)`);

    const to_ = await approverEmails(employee);
    await sendMail({
      to: to_.join(','),
      subject: `Leave request from ${employee.name}`,
      text: `${employee.name} (${employee.employeeId}) applied for ${TYPES[type]} from ${fmt(from)} to ${fmt(to)} (${days} working day(s)).\n\nReason: ${reason}\n\nReview it in Employee Hub under Leave approvals.`,
    });

    go(res, '/leaves', 'success', `Leave request sent for ${days} day(s)`);
  } catch (error) {
    console.error('Apply Leave Error:', error);
    go(res, '/leaves', 'error', 'Could not apply for leave');
  }
};

/**
 * Cancel my own pending request
 */
exports.cancel = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return go(res, '/leaves', 'error', 'Leave not found');
    const leave = await Leave.findOne({ _id: req.params.id, employee: req.user.id });
    if (!leave) return go(res, '/leaves', 'error', 'Leave not found');
    if (leave.status !== 'pending') return go(res, '/leaves', 'error', 'Only pending requests can be cancelled');
    leave.status = 'cancelled';
    await leave.save();
    await logActivity(req, 'cancelled', 'Leave', leave._id, `${leave.from} to ${leave.to}`);
    go(res, '/leaves', 'success', 'Leave request cancelled');
  } catch (error) {
    go(res, '/leaves', 'error', 'Could not cancel');
  }
};

/**
 * Requests waiting for me (manager: my team, HR/admin: everyone)
 */
exports.approvals = async (req, res) => {
  try {
    const status = ['pending', 'approved', 'rejected', 'all'].includes(req.query.status) ? req.query.status : 'pending';
    const ids = await visibleEmployeeIds(req.user);
    const filter = {};
    if (ids) filter.employee = { $in: ids.filter((id) => String(id) !== String(req.user.id)) };
    else if (req.user.id) filter.employee = { $ne: req.user.id };
    if (status !== 'all') filter.status = status;

    const leaves = await Leave.find(filter)
      .populate({ path: 'employee', select: 'name employeeId department designation manager leaveBalance' })
      .sort({ status: 1, createdAt: -1 })
      .limit(200);
    res.render('leave-approvals', {
      title: 'Leave Approvals',
      leaves: leaves.filter((l) => l.employee),
      status,
      types: TYPES,
      fmt,
      canDecide: (leave) => canDecide(req.user, leave),
      success: req.query.success,
      error: req.query.error,
    });
  } catch (error) {
    console.error('Approvals Error:', error);
    res.status(500).render('error', { message: 'Error loading approvals', error: error.message });
  }
};

/**
 * Approve or reject
 */
exports.decide = async (req, res) => {
  const back = '/leaves/approvals';
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return go(res, back, 'error', 'Leave not found');
    const leave = await Leave.findById(req.params.id).populate('employee');
    if (!leave || !leave.employee) return go(res, back, 'error', 'Leave not found');
    if (!canDecide(req.user, leave)) return go(res, back, 'error', "You can't decide on this request");
    if (leave.status !== 'pending') return go(res, back, 'error', 'This request was already decided');

    const decision = req.body.decision;
    if (!['approve', 'reject'].includes(decision)) return go(res, back, 'error', 'Choose approve or reject');
    const comment = String(req.body.comment || '').trim().slice(0, 300);

    if (decision === 'approve' && leave.type !== 'unpaid') {
      // Take the days off the balance, only if enough is left
      const updated = await Employee.findOneAndUpdate(
        { _id: leave.employee._id, [`leaveBalance.${leave.type}`]: { $gte: leave.days } },
        { $inc: { [`leaveBalance.${leave.type}`]: -leave.days } },
        { new: true }
      );
      if (!updated) return go(res, back, 'error', `${leave.employee.name} doesn't have enough ${TYPES[leave.type].toLowerCase()} left`);
    }

    leave.status = decision === 'approve' ? 'approved' : 'rejected';
    leave.decidedBy = req.user.name;
    leave.decidedAt = new Date();
    leave.comment = comment;
    await leave.save();
    await logActivity(req, leave.status, 'Leave', leave._id, `${leave.employee.name}: ${leave.from} to ${leave.to}`);

    await sendMail({
      to: leave.employee.email,
      subject: `Your leave request was ${leave.status}`,
      text: `Hi ${leave.employee.name},\n\nYour ${TYPES[leave.type]} request for ${fmt(leave.from)} to ${fmt(leave.to)} (${leave.days} day(s)) was ${leave.status} by ${req.user.name}.${comment ? `\n\nComment: ${comment}` : ''}\n\nEmployee Hub`,
    });

    go(res, back, 'success', `Leave ${leave.status} for ${leave.employee.name}`);
  } catch (error) {
    console.error('Decide Leave Error:', error);
    go(res, back, 'error', 'Could not save the decision');
  }
};

exports.TYPES = TYPES;
exports.fmt = fmt;
