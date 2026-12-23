/**
 * Payroll: generate monthly payslips (salary breakup + deductions) and PDF download
 */
const mongoose = require('mongoose');
const Payslip = require('../models/Payslip');
const Employee = require('../models/Employee');
const Leave = require('../models/Leave');
const Holiday = require('../models/Holiday');
const { can } = require('../middleware/auth');
const { logActivity } = require('../utils/activity');
const { payslipPdf } = require('../utils/pdf');
const { monthKey, daysInMonth, workingDaysBetween, isValidMonthKey, monthName } = require('../utils/dates');

const go = (res, path, type, msg) => res.redirect(`${path}${path.includes('?') ? '&' : '?'}${type}=${encodeURIComponent(msg)}`);
const round = (n) => Math.round(Number(n) || 0);

// Work out one payslip from the employee's monthly salary
const calculate = async (employee, month, { bonus = 0, incomeTax = null, other = 0 } = {}) => {
  const days = daysInMonth(month);
  const first = days[0];
  const last = days[days.length - 1];
  const holidays = (await Holiday.find({ date: { $gte: first, $lte: last } })).map((h) => h.date);
  const workingDays = workingDaysBetween(first, last, holidays);

  // Unpaid leave days inside this month
  const unpaid = await Leave.find({ employee: employee._id, type: 'unpaid', status: 'approved', from: { $lte: last }, to: { $gte: first } });
  const unpaidDays = unpaid.reduce((sum, l) => {
    const from = l.from < first ? first : l.from;
    const to = l.to > last ? last : l.to;
    return sum + workingDaysBetween(from, to, holidays);
  }, 0);

  const monthly = Number(employee.salary) || 0;
  const basic = round(monthly * 0.5);
  const hra = round(monthly * 0.2);
  const special = round(monthly - basic - hra);
  const gross = basic + hra + special + round(bonus);

  const pf = Math.min(round(basic * 0.12), 1800);
  const professionalTax = gross > 15000 ? 200 : 0;
  // Simple TDS estimate on yearly taxable pay (new regime style slabs), unless HR typed one
  let tds = incomeTax;
  if (tds === null || tds === '' || isNaN(Number(tds))) {
    const yearly = (gross - pf) * 12 - 75000;
    const slabs = [[300000, 0], [700000, 0.05], [1000000, 0.1], [1200000, 0.15], [1500000, 0.2], [Infinity, 0.3]];
    let tax = 0;
    let prev = 0;
    for (const [limit, rate] of slabs) {
      if (yearly > prev) tax += (Math.min(yearly, limit) - prev) * rate;
      prev = limit;
    }
    if (yearly <= 700000) tax = 0; // rebate
    tds = round(tax / 12);
  }
  const unpaidLeave = workingDays ? round((monthly / workingDays) * unpaidDays) : 0;

  return {
    employee: employee._id,
    month,
    earnings: { basic, hra, special, bonus: round(bonus) },
    deductions: { pf, professionalTax, incomeTax: round(tds), unpaidLeave, other: round(other) },
    workingDays,
    unpaidDays,
  };
};

const savePayslip = async (employee, month, options, by) => {
  const data = await calculate(employee, month, options);
  let slip = await Payslip.findOne({ employee: employee._id, month });
  if (!slip) slip = new Payslip(data);
  else slip.set(data);
  slip.generatedBy = by;
  await slip.save();
  return slip;
};

/**
 * Payroll page: HR sees the month for everyone; others see their own payslips
 */
exports.list = async (req, res) => {
  try {
    const month = isValidMonthKey(req.query.month) ? req.query.month : monthKey();
    const isHr = can(req.user, 'managePayroll');
    const [slips, employees] = await Promise.all([
      isHr
        ? Payslip.find({ month }).populate('employee', 'name employeeId department designation').sort({ createdAt: 1 })
        : Payslip.find({ employee: req.user.id }).populate('employee', 'name employeeId').sort({ month: -1 }),
      isHr ? Employee.find({ isDeleted: false, status: 'Active' }).select('name employeeId salary').sort({ name: 1 }) : [],
    ]);
    const totals = slips.reduce((t, s) => ({ gross: t.gross + s.gross, deductions: t.deductions + s.totalDeductions, net: t.net + s.net }), { gross: 0, deductions: 0, net: 0 });
    res.render('payroll', {
      title: 'Payroll',
      month,
      monthLabel: monthName(month),
      slips: slips.filter((s) => s.employee),
      employees,
      totals,
      isHr,
      monthName,
      currentMonth: monthKey(),
      success: req.query.success,
      error: req.query.error,
    });
  } catch (error) {
    console.error('Payroll Error:', error);
    res.status(500).render('error', { message: 'Error loading payroll', error: error.message });
  }
};

/**
 * Generate payslips for everyone, or one employee with bonus / tax overrides
 */
exports.generate = async (req, res) => {
  const month = req.body.month;
  const back = `/payroll?month=${encodeURIComponent(month || '')}`;
  try {
    if (!isValidMonthKey(month)) return go(res, '/payroll', 'error', 'Choose a valid month');
    if (month > monthKey()) return go(res, back, 'error', "Can't run payroll for a future month");

    if (req.body.employee) {
      if (!mongoose.isValidObjectId(req.body.employee)) return go(res, back, 'error', 'Choose an employee');
      const employee = await Employee.findOne({ _id: req.body.employee, isDeleted: false });
      if (!employee) return go(res, back, 'error', 'Employee not found');
      const toNum = (v) => (v === '' || v === undefined ? 0 : Math.max(0, Number(v) || 0));
      await savePayslip(employee, month, {
        bonus: toNum(req.body.bonus),
        incomeTax: req.body.incomeTax === '' || req.body.incomeTax === undefined ? null : toNum(req.body.incomeTax),
        other: toNum(req.body.other),
      }, req.user.name);
      await logActivity(req, 'generated', 'Payslip', employee._id, `${employee.employeeId} ${month}`);
      return go(res, back, 'success', `Payslip generated for ${employee.name}`);
    }

    const employees = await Employee.find({ isDeleted: false, status: 'Active' });
    let count = 0;
    for (const employee of employees) {
      // Don't overwrite a payslip that HR already adjusted by hand for this month
      const exists = await Payslip.exists({ employee: employee._id, month });
      if (exists && req.body.overwrite !== '1') continue;
      await savePayslip(employee, month, {}, req.user.name);
      count += 1;
    }
    await logActivity(req, 'generated', 'Payslip', '', `${count} payslips for ${month}`);
    go(res, back, 'success', count ? `Generated ${count} payslip(s) for ${monthName(month)}` : 'All active employees already have a payslip for this month');
  } catch (error) {
    console.error('Generate Payroll Error:', error);
    go(res, back, 'error', 'Could not generate payslips');
  }
};

// Load a payslip the user may see
const loadSlip = async (req) => {
  if (!mongoose.isValidObjectId(req.params.id)) return null;
  const slip = await Payslip.findById(req.params.id).populate('employee');
  if (!slip || !slip.employee) return null;
  const own = req.user.id && String(slip.employee._id) === String(req.user.id);
  return own || can(req.user, 'managePayroll') ? slip : null;
};

exports.view = async (req, res) => {
  const slip = await loadSlip(req);
  if (!slip) return res.status(404).render('error', { message: 'Payslip not found', error: '' });
  res.render('payslip', { title: `Payslip ${monthName(slip.month)}`, slip, monthLabel: monthName(slip.month) });
};

exports.pdf = async (req, res) => {
  try {
    const slip = await loadSlip(req);
    if (!slip) return res.status(404).render('error', { message: 'Payslip not found', error: '' });
    await logActivity(req, 'downloaded', 'Payslip', slip._id, `${slip.employee.employeeId} ${slip.month}`);
    payslipPdf(res, slip, slip.employee, monthName(slip.month));
  } catch (error) {
    console.error('Payslip PDF Error:', error);
    res.status(500).render('error', { message: 'Error creating PDF', error: error.message });
  }
};

exports.calculate = calculate;
