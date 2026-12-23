/**
 * Routes for departments, attendance, leave, payroll, documents, reports,
 * calendar, exit management, assets and the activity log.
 * All need a login (mounted after requireLogin).
 */
const express = require('express');
const router = express.Router();
const { requirePermission: perm, requireEmployeeAccount: self } = require('../middleware/auth');

const departments = require('../controllers/departmentController');
const attendance = require('../controllers/attendanceController');
const leave = require('../controllers/leaveController');
const payroll = require('../controllers/payrollController');
const documents = require('../controllers/documentController');
const reports = require('../controllers/reportController');
const calendar = require('../controllers/calendarController');
const exit = require('../controllers/exitController');
const assets = require('../controllers/assetController');
const activity = require('../controllers/activityController');

// Departments
router.get('/departments', perm('manageDepartments'), departments.list);
router.post('/departments', perm('manageDepartments'), departments.create);
router.put('/departments/:id', perm('manageDepartments'), departments.update);
router.delete('/departments/:id', perm('manageDepartments'), departments.remove);

// Attendance
router.get('/attendance', self, attendance.myAttendance);
router.post('/attendance/check-in', self, attendance.checkIn);
router.post('/attendance/check-out', self, attendance.checkOut);
router.get('/attendance/team', perm('viewTeam'), attendance.teamAttendance);
router.post('/attendance/mark', perm('manageAttendance'), attendance.markAttendance);

// Leave
router.get('/leaves', self, leave.myLeaves);
router.post('/leaves', self, leave.apply);
router.post('/leaves/:id/cancel', self, leave.cancel);
router.get('/leaves/approvals', perm('approveLeave'), leave.approvals);
router.post('/leaves/:id/decide', perm('approveLeave'), leave.decide);

// Payroll
router.get('/payroll', payroll.list);
router.post('/payroll/generate', perm('managePayroll'), payroll.generate);
router.get('/payroll/:id', payroll.view);
router.get('/payroll/:id/pdf', payroll.pdf);

// Documents
router.get('/documents', documents.list);
router.post('/documents', documents.create);
router.get('/documents/:id', documents.download);
router.delete('/documents/:id', documents.remove);

// Reports
router.get('/reports', perm('viewReports'), reports.page);
router.get('/reports/attendance', perm('viewReports'), reports.attendance);
router.get('/reports/leave', perm('viewReports'), reports.leave);

// Holidays & announcements
router.get('/calendar', calendar.page);
router.post('/holidays', perm('manageHolidays'), calendar.addHoliday);
router.delete('/holidays/:id', perm('manageHolidays'), calendar.removeHoliday);
router.post('/announcements', perm('manageHolidays'), calendar.addAnnouncement);
router.delete('/announcements/:id', perm('manageHolidays'), calendar.removeAnnouncement);

// Exit management
router.get('/exit', exit.page);
router.post('/exit', self, exit.submit);
router.get('/exit/:id', exit.detail);
router.post('/exit/:id/withdraw', self, exit.withdraw);
router.post('/exit/:id/decide', perm('approveExit'), exit.decide);
router.post('/exit/:id/clear', perm('manageExit'), exit.clear);
router.post('/exit/:id/return-asset', perm('manageExit'), exit.returnAsset);
router.post('/exit/:id/settle', perm('manageExit'), exit.settle);
router.get('/exit/:id/letter/:kind', exit.letter);

// Assets
router.get('/assets', perm('manageAssets'), assets.list);
router.post('/assets', perm('manageAssets'), assets.create);
router.post('/assets/:id/assign', perm('manageAssets'), assets.assign);
router.post('/assets/:id/return', perm('manageAssets'), assets.returnAsset);
router.post('/assets/:id/retire', perm('manageAssets'), assets.retire);

// Activity log
router.get('/activity', perm('viewActivity'), activity.list);

module.exports = router;
