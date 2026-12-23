/**
 * Dashboard: numbers and lists that depend on who is looking
 *  - Admin / HR: the whole company
 *  - Manager: their team
 *  - Everyone with an employee record: their own attendance, leave balance and requests
 */
const Employee = require('../models/Employee');
const Attendance = require('../models/Attendance');
const Leave = require('../models/Leave');
const Resignation = require('../models/Resignation');
const Holiday = require('../models/Holiday');
const Announcement = require('../models/Announcement');
const { can } = require('../middleware/auth');
const { visibleEmployeeFilter } = require('../utils/access');
const { dayKey, timeLabel } = require('../utils/dates');

exports.renderDashboard = async (req, res) => {
  try {
    const user = req.user;
    const today = dayKey();
    const showOrg = can(user, 'viewTeam');

    // ---------- Company / team numbers ----------
    let org = null;
    if (showOrg) {
      const scope = await visibleEmployeeFilter(user);
      const employees = await Employee.find(scope).sort({ createdAt: -1 });
      const activeIds = employees.filter((e) => e.status === 'Active').map((e) => e._id);
      const allIds = employees.map((e) => e._id);

      const [presentRecords, leavesToday, pendingLeaves, pendingExits] = await Promise.all([
        Attendance.find({ date: today, employee: { $in: activeIds }, checkIn: { $ne: null } }).populate('employee', 'name designation'),
        Leave.find({ status: 'approved', from: { $lte: today }, to: { $gte: today }, employee: { $in: allIds } }).populate('employee', 'name designation'),
        Leave.countDocuments({ status: 'pending', employee: { $in: allIds.filter((id) => String(id) !== String(user.id)) } }),
        Resignation.countDocuments({
          employee: { $in: allIds.filter((id) => String(id) !== String(user.id)) },
          status: can(user, 'manageExit') ? { $in: ['pending_manager', 'clearance', 'settlement'] } : 'pending_manager',
        }),
      ]);

      const departments = [...new Set(employees.map((e) => e.department))];
      org = {
        stats: {
          total: employees.length,
          active: activeIds.length,
          inactive: employees.length - activeIds.length,
          departments: departments.length,
          presentToday: presentRecords.length,
          onLeaveToday: leavesToday.length,
          pendingRequests: pendingLeaves + pendingExits,
          pendingLeaves,
          pendingExits,
        },
        departmentStats: departments.map((name) => ({
          name,
          count: employees.filter((e) => e.department === name).length,
        })),
        recentEmployees: employees.slice(0, 5),
        presentRecords: presentRecords.filter((r) => r.employee).slice(0, 6),
        leavesToday: leavesToday.filter((l) => l.employee),
        scopeLabel: can(user, 'viewAllEmployees') ? 'Company' : 'My team',
      };
    }

    // ---------- Personal panel ----------
    let me = null;
    if (user.id) {
      const [employee, todayRecord, myPending, myExit] = await Promise.all([
        Employee.findById(user.id),
        Attendance.findOne({ employee: user.id, date: today }),
        Leave.countDocuments({ employee: user.id, status: 'pending' }),
        Resignation.findOne({ employee: user.id, status: { $in: ['pending_manager', 'clearance', 'settlement'] } }),
      ]);
      me = { employee, todayRecord, myPending, myExit };
    }

    const [announcements, holidays] = await Promise.all([
      Announcement.find().sort({ pinned: -1, createdAt: -1 }).limit(3),
      Holiday.find({ date: { $gte: today } }).sort({ date: 1 }).limit(4),
    ]);

    res.render('index', {
      title: 'Dashboard',
      org,
      me,
      announcements,
      holidays,
      today,
      timeLabel,
      success: req.query.success,
      error: req.query.error,
    });
  } catch (error) {
    console.error('Dashboard Error:', error);
    res.status(500).render('error', { message: 'Error loading dashboard', error: error.message });
  }
};
