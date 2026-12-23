/**
 * Exit management:
 * resignation -> manager approval -> department clearance + asset return
 * -> final settlement -> relieving and experience letters (PDF)
 */
const mongoose = require('mongoose');
const Resignation = require('../models/Resignation');
const Employee = require('../models/Employee');
const Asset = require('../models/Asset');
const { can } = require('../middleware/auth');
const { visibleEmployeeIds, isManagerOf } = require('../utils/access');
const { logActivity } = require('../utils/activity');
const { sendMail } = require('../utils/mailer');
const { letterPdf } = require('../utils/pdf');
const { dayKey, isValidDayKey } = require('../utils/dates');

const STAGES = Resignation.STAGES;
const OPEN = ['pending_manager', 'clearance', 'settlement'];
const go = (res, path, type, msg) => res.redirect(`${path}?${type}=${encodeURIComponent(msg)}`);
const round = (n) => Math.max(0, Math.round(Number(n) || 0));

// Who may see / act on this resignation
const rights = (user, resignation) => {
  const emp = resignation.employee;
  const own = Boolean(user.id) && String(emp._id) === String(user.id);
  const hr = can(user, 'manageExit');
  const manager = isManagerOf(user, emp);
  // The manager decides; HR decides when there is no manager
  const decide = !own && resignation.status === 'pending_manager' && (manager || (hr && !emp.manager));
  return { own, hr, manager, view: own || hr || manager, decide, hrOverride: !own && hr && resignation.status === 'pending_manager' };
};

const hrEmails = async () => {
  const hr = await Employee.find({ role: { $in: ['hr', 'admin'] }, isDeleted: false, status: 'Active' }).select('email');
  const list = hr.map((h) => h.email);
  if (!list.length && process.env.ADMIN_EMAIL) list.push(process.env.ADMIN_EMAIL);
  return list;
};

/**
 * Exit page: my resignation + requests I handle
 */
exports.page = async (req, res) => {
  try {
    const mine = req.user.id
      ? await Resignation.find({ employee: req.user.id }).sort({ createdAt: -1 })
      : [];
    let handling = [];
    if (can(req.user, 'approveExit')) {
      const ids = await visibleEmployeeIds(req.user);
      const filter = {};
      if (ids) filter.employee = { $in: ids.filter((id) => String(id) !== String(req.user.id)) };
      else if (req.user.id) filter.employee = { $ne: req.user.id };
      handling = (await Resignation.find(filter).populate('employee', 'name employeeId department designation manager').sort({ createdAt: -1 }).limit(100))
        .filter((r) => r.employee);
    }
    res.render('exit', {
      title: 'Exit Management',
      mine,
      current: mine.find((r) => OPEN.includes(r.status)),
      handling,
      stages: STAGES,
      today: dayKey(),
      success: req.query.success,
      error: req.query.error,
    });
  } catch (error) {
    console.error('Exit Error:', error);
    res.status(500).render('error', { message: 'Error loading exit management', error: error.message });
  }
};

/**
 * Employee submits resignation
 */
exports.submit = async (req, res) => {
  try {
    const { reason, requestedLastDay } = req.body;
    if (!isValidDayKey(requestedLastDay) || requestedLastDay < dayKey()) {
      return go(res, '/exit', 'error', 'Choose a last working day from today onwards');
    }
    if (!String(reason || '').trim()) return go(res, '/exit', 'error', 'Please give a reason');
    if (await Resignation.exists({ employee: req.user.id, status: { $in: OPEN } })) {
      return go(res, '/exit', 'error', 'You already have a resignation in progress');
    }
    const employee = await Employee.findById(req.user.id);
    const r = await Resignation.create({ employee: employee._id, reason, requestedLastDay });
    await logActivity(req, 'submitted', 'Resignation', r._id, `last day ${requestedLastDay}`);

    let to = await hrEmails();
    if (employee.manager) {
      const manager = await Employee.findById(employee.manager);
      if (manager) to = [manager.email, ...to];
    }
    await sendMail({
      to: [...new Set(to)].join(','),
      subject: `Resignation from ${employee.name}`,
      text: `${employee.name} (${employee.employeeId}) submitted a resignation.\nRequested last working day: ${requestedLastDay}\nReason: ${reason}\n\nReview it in Employee Hub under Exit management.`,
    });
    go(res, '/exit', 'success', 'Resignation submitted to your manager');
  } catch (error) {
    console.error('Submit Resignation Error:', error);
    go(res, '/exit', 'error', 'Could not submit resignation');
  }
};

exports.withdraw = async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return go(res, '/exit', 'error', 'Not found');
  const r = await Resignation.findOne({ _id: req.params.id, employee: req.user.id });
  if (!r) return go(res, '/exit', 'error', 'Not found');
  if (r.status !== 'pending_manager') return go(res, '/exit', 'error', 'You can only withdraw before your manager decides');
  r.status = 'withdrawn';
  await r.save();
  await logActivity(req, 'withdrew', 'Resignation', r._id, '');
  go(res, '/exit', 'success', 'Resignation withdrawn');
};

// Load one with the rights check
const load = async (req) => {
  if (!mongoose.isValidObjectId(req.params.id)) return {};
  const r = await Resignation.findById(req.params.id).populate('employee');
  if (!r || !r.employee) return {};
  const ri = rights(req.user, r);
  return ri.view ? { r, ri } : {};
};

/**
 * Detail page with the whole checklist
 */
exports.detail = async (req, res) => {
  const { r, ri } = await load(req);
  if (!r) return res.status(404).render('error', { message: 'Resignation not found', error: '' });
  const [assets, manager] = await Promise.all([
    Asset.find({ assignedTo: r.employee._id }),
    r.employee.manager ? Employee.findById(r.employee.manager).select('name') : null,
  ]);
  const salaryPerDay = (Number(r.employee.salary) || 0) / 30;
  res.render('exit-detail', {
    title: `Exit: ${r.employee.name}`,
    r,
    ri,
    assets,
    manager,
    stages: STAGES,
    suggested: {
      pendingSalary: Math.round(salaryPerDay * Number((r.lastWorkingDay || r.requestedLastDay).slice(8, 10))),
      leaveEncashment: Math.round(salaryPerDay * ((r.employee.leaveBalance && r.employee.leaveBalance.earned) || 0)),
    },
    success: req.query.success,
    error: req.query.error,
  });
};

/**
 * Manager (or HR) approves / rejects
 */
exports.decide = async (req, res) => {
  const { r, ri } = await load(req);
  if (!r) return go(res, '/exit', 'error', 'Not found');
  const back = `/exit/${r._id}`;
  if (!(ri.decide || ri.hrOverride)) return go(res, back, 'error', "You can't decide on this resignation");
  const { decision, lastWorkingDay, comment } = req.body;
  if (!['approve', 'reject'].includes(decision)) return go(res, back, 'error', 'Choose approve or reject');

  if (decision === 'approve') {
    const day = lastWorkingDay || r.requestedLastDay;
    if (!isValidDayKey(day)) return go(res, back, 'error', 'Choose a valid last working day');
    r.lastWorkingDay = day;
    r.status = 'clearance';
    r.clearance = Resignation.CLEARANCE_DEPTS.map((department) => ({ department }));
  } else {
    r.status = 'rejected';
  }
  r.managerDecisionBy = req.user.name;
  r.managerComment = String(comment || '').trim().slice(0, 300);
  await r.save();
  await logActivity(req, decision === 'approve' ? 'approved' : 'rejected', 'Resignation', r._id, r.employee.name);
  await sendMail({
    to: r.employee.email,
    subject: `Your resignation was ${decision === 'approve' ? 'accepted' : 'not accepted'}`,
    text: decision === 'approve'
      ? `Hi ${r.employee.name},\n\nYour resignation was accepted by ${req.user.name}. Your last working day is ${r.lastWorkingDay}.\nHR will now complete department clearance, asset return and your final settlement.\n\nEmployee Hub`
      : `Hi ${r.employee.name},\n\nYour resignation was not accepted by ${req.user.name}.${r.managerComment ? `\nComment: ${r.managerComment}` : ''}\n\nEmployee Hub`,
  });
  go(res, back, 'success', decision === 'approve' ? 'Resignation accepted. Clearance has started.' : 'Resignation rejected');
};

/**
 * HR marks one department as cleared
 */
exports.clear = async (req, res) => {
  const { r, ri } = await load(req);
  if (!r) return go(res, '/exit', 'error', 'Not found');
  const back = `/exit/${r._id}`;
  if (!ri.hr || ri.own) return go(res, back, 'error', 'Only HR can mark clearance');
  if (r.status !== 'clearance') return go(res, back, 'error', 'Clearance is not open');
  const item = r.clearance.find((c) => c.department === req.body.department);
  if (!item) return go(res, back, 'error', 'Unknown department');

  // IT clearance needs all company assets back first
  if (item.department === 'IT') {
    const held = await Asset.countDocuments({ assignedTo: r.employee._id });
    if (held) return go(res, back, 'error', `${held} asset(s) still assigned. Mark them returned first.`);
  }
  item.cleared = true;
  item.clearedBy = req.user.name;
  item.clearedAt = new Date();
  item.note = String(req.body.note || '').trim().slice(0, 200);

  const held = await Asset.countDocuments({ assignedTo: r.employee._id });
  if (r.clearance.every((c) => c.cleared) && !held) r.status = 'settlement';
  await r.save();
  await logActivity(req, 'cleared', 'Resignation', r._id, `${item.department} for ${r.employee.name}`);
  go(res, back, 'success', `${item.department} clearance done${r.status === 'settlement' ? '. Ready for final settlement.' : ''}`);
};

/**
 * Return an asset from the exit page
 */
exports.returnAsset = async (req, res) => {
  const { r, ri } = await load(req);
  if (!r) return go(res, '/exit', 'error', 'Not found');
  const back = `/exit/${r._id}`;
  if (!ri.hr || ri.own) return go(res, back, 'error', 'Only HR can mark assets returned');
  if (!mongoose.isValidObjectId(req.body.asset)) return go(res, back, 'error', 'Asset not found');
  const asset = await Asset.findOne({ _id: req.body.asset, assignedTo: r.employee._id });
  if (!asset) return go(res, back, 'error', 'Asset not found');
  const open = asset.history.find((h) => String(h.employee) === String(r.employee._id) && !h.returnedAt);
  if (open) open.returnedAt = new Date();
  asset.assignedTo = null;
  asset.assignedAt = null;
  asset.status = 'available';
  await asset.save();
  if (r.status === 'clearance' && r.clearance.every((c) => c.cleared) && !(await Asset.countDocuments({ assignedTo: r.employee._id }))) {
    r.status = 'settlement';
    await r.save();
  }
  await logActivity(req, 'returned', 'Asset', asset._id, `${asset.tag} from ${r.employee.name}`);
  go(res, back, 'success', `${asset.tag} marked as returned`);
};

/**
 * HR records the final settlement and completes the exit
 */
exports.settle = async (req, res) => {
  const { r, ri } = await load(req);
  if (!r) return go(res, '/exit', 'error', 'Not found');
  const back = `/exit/${r._id}`;
  if (!ri.hr || ri.own) return go(res, back, 'error', 'Only HR can settle');
  if (r.status !== 'settlement') return go(res, back, 'error', 'Finish clearance and asset return first');

  const s = {
    pendingSalary: round(req.body.pendingSalary),
    leaveEncashment: round(req.body.leaveEncashment),
    bonus: round(req.body.bonus),
    deductions: round(req.body.deductions),
  };
  r.settlement = {
    ...s,
    total: s.pendingSalary + s.leaveEncashment + s.bonus - s.deductions,
    settledBy: req.user.name,
    settledAt: new Date(),
  };
  r.status = 'completed';
  r.completedAt = new Date();
  await r.save();

  // The person has left: mark them inactive so they no longer count or log in
  await Employee.updateOne({ _id: r.employee._id }, { $set: { status: 'Inactive' } });
  await logActivity(req, 'completed', 'Resignation', r._id, `${r.employee.name}, settlement ${r.settlement.total}`);
  await sendMail({
    to: r.employee.email,
    subject: 'Your exit is complete',
    text: `Hi ${r.employee.name},\n\nYour exit process is complete. Final settlement: Rs. ${r.settlement.total.toLocaleString('en-IN')}.\nYour relieving letter and experience certificate are ready; ask HR for a copy.\n\nAll the best!\nEmployee Hub`,
  });
  go(res, back, 'success', 'Exit completed. Letters are ready.');
};

/**
 * Relieving letter / experience certificate (PDF), after completion
 */
exports.letter = async (req, res) => {
  const { r } = await load(req);
  if (!r) return res.status(404).render('error', { message: 'Not found', error: '' });
  if (r.status !== 'completed') return res.status(400).render('error', { message: 'Letter not ready', error: 'Letters are ready once the exit is completed.' });
  const kind = req.params.kind === 'experience' ? 'experience' : 'relieving';
  await logActivity(req, 'downloaded', 'Letter', r._id, `${kind} letter for ${r.employee.name}`);
  letterPdf(res, kind, r.employee, r);
};
