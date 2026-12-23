/**
 * Reports: attendance and leave for a month, as Excel or PDF
 */
const Employee = require('../models/Employee');
const Leave = require('../models/Leave');
const Department = require('../models/Department');
const { buildMonth, pickMonth } = require('./attendanceController');
const { buildWorkbook, sendWorkbook } = require('../utils/excel');
const { tablePdf } = require('../utils/pdf');
const { logActivity } = require('../utils/activity');
const { daysInMonth, monthName, timeLabel } = require('../utils/dates');

exports.page = async (req, res) => {
  res.render('reports', {
    title: 'Reports',
    month: pickMonth(req.query.month),
    departments: await Department.find().sort({ name: 1 }),
  });
};

const employeesFor = (department) => {
  const filter = { isDeleted: false };
  if (department) filter.department = String(department);
  return Employee.find(filter).sort({ name: 1 });
};

// Attendance summary: one row per employee
exports.attendance = async (req, res) => {
  try {
    const month = pickMonth(req.query.month);
    const format = req.query.format === 'pdf' ? 'pdf' : 'xlsx';
    const employees = await employeesFor(req.query.department);
    const { rows } = await buildMonth(employees, month);
    const data = rows.map((r) => {
      const hours = r.cells.reduce((sum, c) => sum + (c.record && c.record.checkIn && c.record.checkOut ? (c.record.checkOut - c.record.checkIn) / 36e5 : 0), 0);
      return {
        employeeId: r.employee.employeeId,
        name: r.employee.name,
        department: r.employee.department,
        present: r.present,
        leave: r.leave,
        absent: r.absent,
        hours: Math.round(hours * 10) / 10,
      };
    });
    const columns = [
      { header: 'Employee ID', key: 'employeeId', width: 14 },
      { header: 'Name', key: 'name', width: 26 },
      { header: 'Department', key: 'department', width: 16 },
      { header: 'Present days', key: 'present', width: 14 },
      { header: 'Leave days', key: 'leave', width: 12 },
      { header: 'Absent days', key: 'absent', width: 13 },
      { header: 'Hours worked', key: 'hours', width: 14 },
    ];
    await logActivity(req, 'exported', 'Report', '', `Attendance ${month} (${format})`);
    if (format === 'pdf') {
      return tablePdf(res, `attendance-${month}.pdf`, 'Attendance report', monthName(month), columns, data);
    }

    // Excel also gets a second sheet with the day-by-day grid
    const workbook = buildWorkbook('Summary', columns, data);
    const days = daysInMonth(month);
    const grid = workbook.addWorksheet('Daily', { views: [{ state: 'frozen', xSplit: 2, ySplit: 1 }] });
    grid.columns = [
      { header: 'Employee ID', key: 'id', width: 13 },
      { header: 'Name', key: 'name', width: 22 },
      ...days.map((d) => ({ header: d.slice(8), key: d, width: 4 })),
    ];
    rows.forEach((r) => {
      const row = { id: r.employee.employeeId, name: r.employee.name };
      r.cells.forEach((c) => { row[c.key] = c.code; });
      grid.addRow(row);
    });
    grid.getRow(1).font = { bold: true };
    grid.addRow([]);
    grid.addRow(['Key', 'P present, L leave, H holiday, W weekend, A absent']);
    await sendWorkbook(res, workbook, `attendance-${month}`);
  } catch (error) {
    console.error('Attendance Report Error:', error);
    res.status(500).render('error', { message: 'Error creating report', error: error.message });
  }
};

// Leave report: every request that touches the month
exports.leave = async (req, res) => {
  try {
    const month = pickMonth(req.query.month);
    const format = req.query.format === 'pdf' ? 'pdf' : 'xlsx';
    const days = daysInMonth(month);
    const employees = await employeesFor(req.query.department);
    const leaves = await Leave.find({
      employee: { $in: employees.map((e) => e._id) },
      from: { $lte: days[days.length - 1] },
      to: { $gte: days[0] },
    })
      .populate('employee', 'name employeeId department')
      .sort({ from: 1 });
    const statusLabel = { pending: 'Pending', approved: 'Approved', rejected: 'Rejected', cancelled: 'Cancelled' };
    const data = leaves.filter((l) => l.employee).map((l) => ({
      employeeId: l.employee.employeeId,
      name: l.employee.name,
      department: l.employee.department,
      type: Leave.TYPES[l.type],
      from: l.from,
      to: l.to,
      days: l.days,
      status: statusLabel[l.status],
      decidedBy: l.decidedBy || '',
    }));
    const columns = [
      { header: 'Employee ID', key: 'employeeId', width: 13 },
      { header: 'Name', key: 'name', width: 22 },
      { header: 'Department', key: 'department', width: 14 },
      { header: 'Type', key: 'type', width: 14 },
      { header: 'From', key: 'from', width: 12 },
      { header: 'To', key: 'to', width: 12 },
      { header: 'Days', key: 'days', width: 7 },
      { header: 'Status', key: 'status', width: 11 },
      { header: 'Decided by', key: 'decidedBy', width: 18 },
    ];
    await logActivity(req, 'exported', 'Report', '', `Leave ${month} (${format})`);
    if (format === 'pdf') return tablePdf(res, `leave-${month}.pdf`, 'Leave report', monthName(month), columns, data);
    await sendWorkbook(res, buildWorkbook('Leave', columns, data, { statusKey: 'status' }), `leave-${month}`);
  } catch (error) {
    console.error('Leave Report Error:', error);
    res.status(500).render('error', { message: 'Error creating report', error: error.message });
  }
};

exports.timeLabel = timeLabel;
