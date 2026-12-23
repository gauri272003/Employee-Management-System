/**
 * Employee Controller
 * Employee records: list, profile, add, edit, deactivate, export.
 * What each person sees depends on their role (see utils/access.js).
 */

const mongoose = require('mongoose');
const Employee = require('../models/Employee');
const Department = require('../models/Department');
const Leave = require('../models/Leave');
const Attendance = require('../models/Attendance');
const Asset = require('../models/Asset');
const DocumentModel = require('../models/Document');
const Payslip = require('../models/Payslip');
const Resignation = require('../models/Resignation');
const { can, ROLES, ROLE_LABELS } = require('../middleware/auth');
const { visibleEmployeeFilter, canViewEmployee } = require('../utils/access');
const { logActivity } = require('../utils/activity');
const { dayKey, timeLabel } = require('../utils/dates');

// Escape special characters so user search text is matched literally
const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Build the MongoDB filter from the list page's search, department and status
const buildFilter = ({ search, department, status } = {}) => {
  const filter = {};
  if (search) {
    const pattern = escapeRegex(String(search).trim());
    filter.$or = [
      { name: { $regex: pattern, $options: 'i' } },
      { employeeId: { $regex: pattern, $options: 'i' } },
      { email: { $regex: pattern, $options: 'i' } },
    ];
  }
  if (department) filter.department = String(department);
  if (status) filter.status = String(status);
  return filter;
};

// Combine the role filter with the search filter
const scopedFilter = async (user, query) => {
  const scope = await visibleEmployeeFilter(user);
  const search = buildFilter(query);
  return { $and: [scope, search] };
};

// Render the "not found" page for bad or unknown employee links
const renderNotFound = (res) =>
  res.status(404).render('error', {
    message: 'Employee not found',
    error: 'The requested employee does not exist or has been deleted',
  });

const renderDenied = (res) =>
  res.status(403).render('error', {
    message: 'Access denied',
    error: "Your role doesn't allow you to see this employee.",
  });

// Roles this user is allowed to give to others
const assignableRoles = (user) => (can(user, 'assignTopRoles') ? ROLES : ['manager', 'employee']);

// HR can't change the admin's or another HR person's record; only the admin can
const isProtectedFrom = (user, employee) =>
  !can(user, 'assignTopRoles') &&
  ['admin', 'hr'].includes(employee.role) &&
  String(employee._id) !== String(user.id);

// Data the add/edit forms need (departments, managers, roles)
const formOptions = async (user, excludeId = null) => {
  const [departments, managers] = await Promise.all([
    Department.find().sort({ name: 1 }),
    Employee.find({
      isDeleted: false,
      status: 'Active',
      role: { $in: ['admin', 'hr', 'manager'] },
      ...(excludeId ? { _id: { $ne: excludeId } } : {}),
    })
      .sort({ name: 1 })
      .select('name employeeId designation'),
  ]);
  return { departments, managers, roles: assignableRoles(user), roleLabels: ROLE_LABELS };
};

// Check the parts of the form that the model can't check by itself
const checkFormExtras = async (body, user, employeeId = null) => {
  const errors = [];
  if (body.department && !(await Department.exists({ name: body.department }))) {
    errors.push('Please choose a department from the list');
  }
  if (body.role && !assignableRoles(user).includes(body.role)) {
    errors.push("You can't give that role");
  }
  if (body.manager) {
    if (!mongoose.isValidObjectId(body.manager)) errors.push('Please choose a valid manager');
    else if (employeeId && String(body.manager) === String(employeeId)) errors.push("An employee can't be their own manager");
    else if (!(await Employee.exists({ _id: body.manager, isDeleted: false }))) errors.push('Manager not found');
  }
  if (body.password && String(body.password).length < 8) {
    errors.push('Login password must be at least 8 characters');
  }
  return errors;
};

const validationMessage = (error) => {
  if (error.code === 11000) {
    const field = Object.keys(error.keyPattern || {})[0];
    return `${field === 'employeeId' ? 'Employee ID' : 'Email'} already exists`;
  }
  if (error.name === 'ValidationError') {
    return Object.values(error.errors).map((err) => err.message).join(', ');
  }
  return null;
};

/**
 * @desc    Render Add Employee Form
 * @route   GET /employees/add
 */
exports.renderAddForm = async (req, res) => {
  res.render('add-employee', {
    title: 'Add Employee',
    ...(await formOptions(req.user)),
  });
};

/**
 * @desc    Add new employee
 * @route   POST /employees
 */
exports.addEmployee = async (req, res) => {
  const body = req.body;
  try {
    const extraErrors = await checkFormExtras(body, req.user);
    if (extraErrors.length) {
      return res.status(400).render('add-employee', {
        title: 'Add Employee',
        error: extraErrors.join(', '),
        formData: body,
        ...(await formOptions(req.user)),
      });
    }

    const employee = new Employee({
      name: body.name,
      employeeId: body.employeeId,
      email: body.email,
      phone: body.phone,
      department: body.department,
      designation: body.designation,
      joiningDate: body.joiningDate,
      salary: body.salary,
      status: body.status || 'Active',
      role: body.role || 'employee',
      manager: body.manager || null,
    });
    if (body.password) await employee.setPassword(body.password);
    await employee.save();

    await logActivity(req, 'created', 'Employee', employee._id, `${employee.employeeId} ${employee.name}`);
    res.redirect('/employees?success=Employee added successfully');
  } catch (error) {
    console.error('Add Employee Error:', error.message);
    res.status(400).render('add-employee', {
      title: 'Add Employee',
      error: validationMessage(error) || 'Error adding employee. Please try again.',
      formData: body,
      ...(await formOptions(req.user)),
    });
  }
};

/**
 * @desc    List employees (with search and filters), limited by role
 * @route   GET /employees
 */
exports.getAllEmployees = async (req, res) => {
  try {
    // Employees only have their own profile
    if (req.user.role === 'employee') {
      return req.user.id ? res.redirect(`/employees/${req.user.id}`) : renderDenied(res);
    }

    const { search, department, status } = req.query;
    const filter = await scopedFilter(req.user, req.query);
    const [employees, departments] = await Promise.all([
      Employee.find(filter).populate('manager', 'name').sort({ createdAt: -1 }),
      Department.find().sort({ name: 1 }),
    ]);

    res.render('employee-list', {
      title: 'Employee List',
      employees,
      departments,
      filters: { search, department, status },
      success: req.query.success,
    });
  } catch (error) {
    console.error('Get Employees Error:', error);
    res.status(500).render('error', {
      message: 'Error loading employees',
      error: error.message,
    });
  }
};

/**
 * @desc    Employee profile with leave, attendance, assets, documents and payslips
 * @route   GET /employees/:id
 */
exports.getEmployeeProfile = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return renderNotFound(res);
    const employee = await Employee.findOne({ _id: req.params.id, isDeleted: false }).populate(
      'manager',
      'name designation'
    );
    if (!employee) return renderNotFound(res);
    if (!canViewEmployee(req.user, employee)) return renderDenied(res);

    const isSelf = Boolean(req.user.id) && String(req.user.id) === String(employee._id);
    const seesPrivate = isSelf || can(req.user, 'viewAllEmployees');

    const [team, leaves, attendance, assets, documents, payslips, resignation, hasLogin] = await Promise.all([
      Employee.find({ manager: employee._id, isDeleted: false }).select('name designation').sort({ name: 1 }),
      Leave.find({ employee: employee._id }).sort({ createdAt: -1 }).limit(5),
      Attendance.find({ employee: employee._id }).sort({ date: -1 }).limit(7),
      Asset.find({ assignedTo: employee._id }).sort({ assignedAt: -1 }),
      seesPrivate ? DocumentModel.find({ employee: employee._id }).sort({ createdAt: -1 }) : [],
      seesPrivate ? Payslip.find({ employee: employee._id }).sort({ month: -1 }).limit(6) : [],
      Resignation.findOne({ employee: employee._id }).sort({ createdAt: -1 }),
      Employee.exists({ _id: employee._id, passwordHash: { $exists: true, $ne: null } }),
    ]);

    res.render('employee-profile', {
      title: `${employee.name} - Profile`,
      employee,
      team,
      leaves,
      attendance,
      assets,
      documents,
      payslips,
      resignation,
      hasLogin: Boolean(hasLogin),
      isSelf,
      seesPrivate,
      leaveTypes: Leave.TYPES,
      docTypes: DocumentModel.TYPES,
      exitStages: Resignation.STAGES,
      roleLabels: ROLE_LABELS,
      canEdit: can(req.user, 'manageEmployees') && !isProtectedFrom(req.user, employee),
      today: dayKey(),
      timeLabel,
      success: req.query.success,
      error: req.query.error,
    });
  } catch (error) {
    console.error('Get Employee Profile Error:', error);
    res.status(500).render('error', {
      message: 'Error loading employee profile',
      error: error.message,
    });
  }
};

/**
 * @desc    Render Edit Employee Form
 * @route   GET /employees/:id/edit
 */
exports.renderEditForm = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return renderNotFound(res);
    const employee = await Employee.findOne({ _id: req.params.id, isDeleted: false });
    if (!employee) return renderNotFound(res);
    if (isProtectedFrom(req.user, employee)) return renderDenied(res);

    res.render('edit-employee', {
      title: `Edit ${employee.name}`,
      employee: {
        ...employee.toObject(),
        joiningDate: employee.joiningDate.toISOString().split('T')[0],
        manager: employee.manager ? String(employee.manager) : '',
      },
      ...(await formOptions(req.user, employee._id)),
      hasPassword: Boolean(await Employee.exists({ _id: employee._id, passwordHash: { $exists: true, $ne: null } })),
    });
  } catch (error) {
    console.error('Render Edit Form Error:', error);
    res.status(500).render('error', {
      message: 'Error loading edit form',
      error: error.message,
    });
  }
};

/**
 * @desc    Update employee
 * @route   PUT /employees/:id
 */
exports.updateEmployee = async (req, res) => {
  const body = req.body;
  let original = null;
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return renderNotFound(res);
    original = await Employee.findOne({ _id: req.params.id, isDeleted: false });
    if (!original) return renderNotFound(res);
    if (isProtectedFrom(req.user, original)) return renderDenied(res);

    // Keep the current role if none was sent, or if this user may not hand out that role
    if (!body.role || (body.role === original.role && !assignableRoles(req.user).includes(body.role))) {
      body.role = original.role;
    }

    const extraErrors = await checkFormExtras(
      { ...body, role: body.role === original.role ? undefined : body.role },
      req.user,
      original._id
    );
    if (extraErrors.length) throw Object.assign(new Error(extraErrors.join(', ')), { formError: true });

    const changed = [];
    ['name', 'email', 'phone', 'department', 'designation', 'salary', 'status', 'role'].forEach((field) => {
      if (body[field] === undefined) return;
      if (String(original[field]) !== String(body[field])) changed.push(field);
      original[field] = body[field];
    });
    original.joiningDate = body.joiningDate;
    const newManager = body.manager || null;
    if (String(original.manager || '') !== String(newManager || '')) changed.push('manager');
    original.manager = newManager;

    if (body.password) {
      await original.setPassword(body.password);
      changed.push('login password');
    }

    await original.save();
    await logActivity(req, 'updated', 'Employee', original._id, `${original.employeeId}: ${changed.join(', ') || 'no changes'}`);
    res.redirect(`/employees/${original._id}?success=Employee updated successfully`);
  } catch (error) {
    console.error('Update Employee Error:', error.message);
    const message = error.formError ? error.message : validationMessage(error);
    if (!message) {
      return res.status(500).render('error', { message: 'Error updating employee', error: error.message });
    }
    res.status(400).render('edit-employee', {
      title: `Edit ${original ? original.name : 'Employee'}`,
      employee: {
        ...body,
        _id: req.params.id,
        employeeId: original ? original.employeeId : '',
      },
      error: message,
      ...(await formOptions(req.user, req.params.id)),
    });
  }
};

/**
 * @desc    Deactivate (soft delete) employee
 * @route   DELETE /employees/:id
 */
exports.deleteEmployee = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json({ success: false, message: 'Employee not found' });
    }
    const employee = await Employee.findOne({ _id: req.params.id, isDeleted: false });
    if (!employee) {
      return res.status(404).json({ success: false, message: 'Employee not found' });
    }
    if (req.user.id && String(employee._id) === String(req.user.id)) {
      return res.status(400).json({ success: false, message: "You can't delete your own account" });
    }
    if (isProtectedFrom(req.user, employee)) {
      return res.status(403).json({ success: false, message: 'Only the admin can delete HR or admin accounts' });
    }

    await employee.softDelete();
    // People who reported to them now have no manager
    await Employee.updateMany({ manager: employee._id }, { $set: { manager: null } });
    await logActivity(req, 'deleted', 'Employee', employee._id, `${employee.employeeId} ${employee.name}`);

    res.json({ success: true, message: 'Employee deleted successfully' });
  } catch (error) {
    console.error('Delete Employee Error:', error);
    res.status(500).json({ success: false, message: 'Error deleting employee', error: error.message });
  }
};

/**
 * @desc    Employee stats (JSON)
 * @route   GET /api/employees/stats
 */
exports.getEmployeeStats = async (req, res) => {
  try {
    const employees = await Employee.find(await visibleEmployeeFilter(req.user));
    const stats = {
      total: employees.length,
      active: employees.filter((emp) => emp.status === 'Active').length,
      inactive: employees.filter((emp) => emp.status === 'Inactive').length,
      byDepartment: {},
    };
    employees.forEach((emp) => {
      stats.byDepartment[emp.department] = (stats.byDepartment[emp.department] || 0) + 1;
    });
    res.json({ success: true, data: stats });
  } catch (error) {
    console.error('Get Stats Error:', error);
    res.status(500).json({ success: false, message: 'Error fetching statistics', error: error.message });
  }
};

/**
 * @desc    Download the employee list (with current filters) as an Excel file
 * @route   GET /employees/export
 */
exports.exportEmployees = async (req, res) => {
  try {
    const { buildWorkbook, sendWorkbook } = require('../utils/excel');
    const employees = await Employee.find(await scopedFilter(req.user, req.query))
      .populate('manager', 'name')
      .sort({ employeeId: 1 });
    const showSalary = can(req.user, 'viewAllEmployees');

    const columns = [
      { header: 'Employee ID', key: 'employeeId', width: 14 },
      { header: 'Name', key: 'name', width: 24 },
      { header: 'Email', key: 'email', width: 30 },
      { header: 'Phone', key: 'phone', width: 14 },
      { header: 'Department', key: 'department', width: 14 },
      { header: 'Designation', key: 'designation', width: 24 },
      { header: 'Manager', key: 'manager', width: 22 },
      { header: 'Role', key: 'role', width: 11 },
      { header: 'Joining Date', key: 'joiningDate', width: 14, style: { numFmt: 'dd-mmm-yyyy' } },
      ...(showSalary ? [{ header: 'Salary (INR)', key: 'salary', width: 14, style: { numFmt: '#,##0' } }] : []),
      { header: 'Status', key: 'status', width: 11 },
    ];
    const rows = employees.map((emp) => ({
      employeeId: emp.employeeId,
      name: emp.name,
      email: emp.email,
      phone: emp.phone,
      department: emp.department,
      designation: emp.designation,
      manager: emp.manager ? emp.manager.name : '',
      role: ROLE_LABELS[emp.role] || emp.role,
      joiningDate: emp.joiningDate,
      salary: emp.salary,
      status: emp.status,
    }));

    const workbook = buildWorkbook('Employees', columns, rows, { statusKey: 'status' });
    await logActivity(req, 'exported', 'Employee', '', `${rows.length} employees to Excel`);
    await sendWorkbook(res, workbook, 'employees');
  } catch (error) {
    console.error('Export Error:', error);
    res.status(500).render('error', { message: 'Error exporting employees', error: error.message });
  }
};
