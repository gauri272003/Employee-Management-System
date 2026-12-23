/**
 * Attendance: daily check-in / check-out and monthly views
 */
const mongoose = require('mongoose');
const Attendance = require('../models/Attendance');
const Employee = require('../models/Employee');
const Leave = require('../models/Leave');
const Holiday = require('../models/Holiday');
const Department = require('../models/Department');
const { can } = require('../middleware/auth');
const { visibleEmployeeFilter } = require('../utils/access');
const { logActivity } = require('../utils/activity');
const { dayKey, monthKey, timeLabel, daysInMonth, weekday, isValidMonthKey, isValidDayKey, monthName, TZ } = require('../utils/dates');

// Status code for one employee on one day
//  P present, L leave, H holiday, W weekend, A absent, '' future / before joining
const dayStatus = ({ key, today, record, onLeave, holiday, joinKey }) => {
  if (record && record.checkIn) return 'P';
  if (onLeave) return 'L';
  if (holiday) return 'H';
  const wd = weekday(key);
  if (wd === 0 || wd === 6) return 'W';
  if (key > today || (joinKey && key < joinKey)) return '';
  return 'A';
};

// Build the month data for a list of employees
const buildMonth = async (employees, month) => {
  const days = daysInMonth(month);
  const first = days[0];
  const last = days[days.length - 1];
  const ids = employees.map((e) => e._id);
  const today = dayKey();

  const [records, leaves, holidays] = await Promise.all([
    Attendance.find({ employee: { $in: ids }, date: { $gte: first, $lte: last } }),
    Leave.find({ employee: { $in: ids }, status: 'approved', from: { $lte: last }, to: { $gte: first } }),
    Holiday.find({ date: { $gte: first, $lte: last } }),
  ]);
  const holidayMap = Object.fromEntries(holidays.map((h) => [h.date, h.name]));
  const recordMap = new Map(records.map((r) => [`${r.employee}|${r.date}`, r]));

  const rows = employees.map((emp) => {
    const empLeaves = leaves.filter((l) => String(l.employee) === String(emp._id));
    const joinKey = emp.joiningDate ? dayKey(emp.joiningDate) : null;
    const cells = days.map((key) => {
      const record = recordMap.get(`${emp._id}|${key}`);
      const onLeave = empLeaves.some((l) => l.from <= key && l.to >= key);
      return { key, record, code: dayStatus({ key, today, record, onLeave, holiday: holidayMap[key], joinKey }) };
    });
    const count = (c) => cells.filter((x) => x.code === c).length;
    return { employee: emp, cells, present: count('P'), leave: count('L'), absent: count('A') };
  });

  return { days, rows, holidayMap, today };
};

const pickMonth = (q) => (isValidMonthKey(q) ? q : monthKey());

// Change a month key by n months
const shiftMonth = (month, n) => {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return d.toISOString().slice(0, 7);
};

/**
 * My attendance: today's check-in / out and my month
 */
exports.myAttendance = async (req, res) => {
  try {
    const month = pickMonth(req.query.month);
    const employee = await Employee.findById(req.user.id);
    if (!employee) return res.status(404).render('error', { message: 'Employee not found', error: '' });
    const data = await buildMonth([employee], month);
    const todayRecord = await Attendance.findOne({ employee: employee._id, date: data.today });
    res.render('attendance', {
      title: 'My Attendance',
      month,
      monthLabel: monthName(month),
      prevMonth: shiftMonth(month, -1),
      nextMonth: shiftMonth(month, 1),
      row: data.rows[0],
      holidayMap: data.holidayMap,
      today: data.today,
      todayRecord,
      timeLabel,
      timezone: TZ,
      success: req.query.success,
      error: req.query.error,
    });
  } catch (error) {
    console.error('Attendance Error:', error);
    res.status(500).render('error', { message: 'Error loading attendance', error: error.message });
  }
};

exports.checkIn = async (req, res) => {
  try {
    const today = dayKey();
    const existing = await Attendance.findOne({ employee: req.user.id, date: today });
    if (existing && existing.checkIn) {
      return res.redirect(`${safeBack(req.body.back)}?error=${encodeURIComponent('You already checked in today')}`);
    }
    await Attendance.findOneAndUpdate(
      { employee: req.user.id, date: today },
      { $set: { checkIn: new Date() } },
      { upsert: true, new: true }
    );
    await logActivity(req, 'checked in', 'Attendance', req.user.id, today);
    res.redirect(`${safeBack(req.body.back)}?success=${encodeURIComponent('Checked in. Have a good day!')}`);
  } catch (error) {
    console.error('Check-in Error:', error);
    res.redirect(`/attendance?error=${encodeURIComponent('Could not check in')}`);
  }
};

exports.checkOut = async (req, res) => {
  try {
    const today = dayKey();
    const record = await Attendance.findOne({ employee: req.user.id, date: today });
    if (!record || !record.checkIn) {
      return res.redirect(`${safeBack(req.body.back)}?error=${encodeURIComponent('Check in first')}`);
    }
    if (record.checkOut) {
      return res.redirect(`${safeBack(req.body.back)}?error=${encodeURIComponent('You already checked out today')}`);
    }
    record.checkOut = new Date();
    await record.save();
    await logActivity(req, 'checked out', 'Attendance', req.user.id, today);
    res.redirect(`${safeBack(req.body.back)}?success=${encodeURIComponent('Checked out. See you tomorrow!')}`);
  } catch (error) {
    console.error('Check-out Error:', error);
    res.redirect(`/attendance?error=${encodeURIComponent('Could not check out')}`);
  }
};

const safeBack = (back) => (back === '/' ? '/' : '/attendance');

/**
 * Team / company attendance for a month
 */
exports.teamAttendance = async (req, res) => {
  try {
    const month = pickMonth(req.query.month);
    const scope = await visibleEmployeeFilter(req.user);
    const filter = { ...scope };
    if (req.query.department) filter.department = String(req.query.department);
    const [employees, departments] = await Promise.all([
      Employee.find(filter).sort({ name: 1 }),
      Department.find().sort({ name: 1 }),
    ]);
    const data = await buildMonth(employees, month);
    res.render('attendance-team', {
      title: 'Team Attendance',
      month,
      monthLabel: monthName(month),
      prevMonth: shiftMonth(month, -1),
      nextMonth: shiftMonth(month, 1),
      ...data,
      departments,
      department: req.query.department || '',
      canEdit: can(req.user, 'manageAttendance'),
      timeLabel,
      employees,
      success: req.query.success,
      error: req.query.error,
    });
  } catch (error) {
    console.error('Team Attendance Error:', error);
    res.status(500).render('error', { message: 'Error loading attendance', error: error.message });
  }
};

// Turn "YYYY-MM-DD" + "HH:MM" (company time zone) into a Date
const toDate = (key, hhmm) => {
  if (!hhmm) return null;
  if (!/^\d{2}:\d{2}$/.test(hhmm)) return undefined;
  // Find the UTC offset of the company time zone on that day
  const probe = new Date(`${key}T12:00:00Z`);
  const local = new Date(probe.toLocaleString('en-US', { timeZone: TZ }));
  const offsetMs = local - new Date(probe.toLocaleString('en-US', { timeZone: 'UTC' }));
  return new Date(new Date(`${key}T${hhmm}:00Z`).getTime() - offsetMs);
};

/**
 * HR fixes or adds a record
 */
exports.markAttendance = async (req, res) => {
  const backUrl = `/attendance/team?month=${encodeURIComponent((req.body.date || '').slice(0, 7))}`;
  try {
    const { employee, date, checkIn, checkOut } = req.body;
    if (!mongoose.isValidObjectId(employee) || !isValidDayKey(date)) {
      return res.redirect(`${backUrl}&error=${encodeURIComponent('Choose an employee and a valid date')}`);
    }
    if (date > dayKey()) return res.redirect(`${backUrl}&error=${encodeURIComponent("Can't mark attendance for a future date")}`);
    const inAt = toDate(date, checkIn);
    const outAt = toDate(date, checkOut);
    if (inAt === undefined || outAt === undefined) return res.redirect(`${backUrl}&error=${encodeURIComponent('Use times like 09:30')}`);
    if (inAt && outAt && outAt <= inAt) return res.redirect(`${backUrl}&error=${encodeURIComponent('Check-out must be after check-in')}`);

    if (!inAt && !outAt) {
      await Attendance.deleteOne({ employee, date });
    } else {
      await Attendance.findOneAndUpdate(
        { employee, date },
        { $set: { checkIn: inAt, checkOut: outAt, note: 'Edited by HR' } },
        { upsert: true }
      );
    }
    await logActivity(req, 'edited', 'Attendance', employee, `${date} in ${checkIn || '-'} out ${checkOut || '-'}`);
    res.redirect(`${backUrl}&success=${encodeURIComponent('Attendance saved')}`);
  } catch (error) {
    console.error('Mark Attendance Error:', error);
    res.redirect(`${backUrl}&error=${encodeURIComponent('Could not save attendance')}`);
  }
};

exports.buildMonth = buildMonth;
exports.pickMonth = pickMonth;
