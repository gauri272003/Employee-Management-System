/**
 * Employee Controller
 * Contains all business logic for employee operations
 */

const mongoose = require('mongoose');
const Employee = require('../models/Employee');

// Escape special characters so user search text is matched literally
const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Build the MongoDB filter from the list page's search, department and status
const buildFilter = ({ search, department, status } = {}) => {
  const filter = { isDeleted: false };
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

// Render the "not found" page for bad or unknown employee links
const renderNotFound = (res) =>
  res.status(404).render('error', {
    message: 'Employee not found',
    error: 'The requested employee does not exist or has been deleted',
  });

/**
 * @desc    Render Dashboard with statistics
 * @route   GET /
 */
exports.renderDashboard = async (req, res) => {
  try {
    // Get all active employees
    const employees = await Employee.findActive().sort({ createdAt: -1 });

    // Calculate statistics
    const totalEmployees = employees.length;
    const activeEmployees = employees.filter((emp) => emp.status === 'Active').length;
    const inactiveEmployees = employees.filter((emp) => emp.status === 'Inactive').length;

    // Get unique departments
    const departments = [...new Set(employees.map((emp) => emp.department))];
    const totalDepartments = departments.length;

    // Department-wise count
    const departmentStats = departments.map((dept) => ({
      name: dept,
      count: employees.filter((emp) => emp.department === dept).length,
    }));

    // Recent employees (last 5)
    const recentEmployees = employees.slice(0, 5);

    res.render('index', {
      title: 'Dashboard',
      stats: {
        total: totalEmployees,
        active: activeEmployees,
        inactive: inactiveEmployees,
        departments: totalDepartments,
      },
      departmentStats,
      recentEmployees,
    });
  } catch (error) {
    console.error('Dashboard Error:', error);
    res.status(500).render('error', {
      message: 'Error loading dashboard',
      error: error.message,
    });
  }
};

/**
 * @desc    Render Add Employee Form
 * @route   GET /employees/add
 */
exports.renderAddForm = (req, res) => {
  res.render('add-employee', {
    title: 'Add Employee',
  });
};

/**
 * @desc    Add new employee
 * @route   POST /employees
 */
exports.addEmployee = async (req, res) => {
  try {
    const {
      name,
      employeeId,
      email,
      phone,
      department,
      designation,
      joiningDate,
      salary,
      status,
    } = req.body;

    // Create new employee
    const employee = await Employee.create({
      name,
      employeeId,
      email,
      phone,
      department,
      designation,
      joiningDate,
      salary,
      status: status || 'Active',
    });

    console.log('✅ Employee added successfully:', employee.employeeId);

    // Redirect to employee list with success message
    res.redirect('/employees?success=Employee added successfully');
  } catch (error) {
    console.error('Add Employee Error:', error);

    // Handle duplicate key error
    if (error.code === 11000) {
      const field = Object.keys(error.keyPattern)[0];
      return res.status(400).render('add-employee', {
        title: 'Add Employee',
        error: `${field === 'employeeId' ? 'Employee ID' : 'Email'} already exists`,
        formData: req.body,
      });
    }

    // Handle validation errors
    if (error.name === 'ValidationError') {
      const messages = Object.values(error.errors).map((err) => err.message);
      return res.status(400).render('add-employee', {
        title: 'Add Employee',
        error: messages.join(', '),
        formData: req.body,
      });
    }

    res.status(500).render('add-employee', {
      title: 'Add Employee',
      error: 'Error adding employee. Please try again.',
      formData: req.body,
    });
  }
};

/**
 * @desc    Get all employees (excluding soft deleted)
 * @route   GET /employees
 */
exports.getAllEmployees = async (req, res) => {
  try {
    const { search, department, status } = req.query;
    const filter = buildFilter(req.query);

    // Get employees with filters
    const employees = await Employee.find(filter).sort({ createdAt: -1 });

    res.render('employee-list', {
      title: 'Employee List',
      employees,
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
 * @desc    Get single employee profile
 * @route   GET /employees/:id
 */
exports.getEmployeeProfile = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return renderNotFound(res);
    const employee = await Employee.findOne({
      _id: req.params.id,
      isDeleted: false,
    });

    if (!employee) {
      return res.status(404).render('error', {
        message: 'Employee not found',
        error: 'The requested employee does not exist or has been deleted',
      });
    }

    res.render('employee-profile', {
      title: `${employee.name} - Profile`,
      employee,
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
    const employee = await Employee.findOne({
      _id: req.params.id,
      isDeleted: false,
    });

    if (!employee) {
      return res.status(404).render('error', {
        message: 'Employee not found',
        error: 'The requested employee does not exist or has been deleted',
      });
    }

    // Format date for input field (YYYY-MM-DD)
    const formattedDate = employee.joiningDate.toISOString().split('T')[0];

    res.render('edit-employee', {
      title: `Edit ${employee.name}`,
      employee: {
        ...employee.toObject(),
        joiningDate: formattedDate,
      },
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
 * @desc    Update employee details
 * @route   PUT /employees/:id
 */
exports.updateEmployee = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return renderNotFound(res);
    const {
      name,
      email,
      phone,
      department,
      designation,
      joiningDate,
      salary,
      status,
    } = req.body;

    // Find employee
    const employee = await Employee.findOne({
      _id: req.params.id,
      isDeleted: false,
    });

    if (!employee) {
      return res.status(404).render('error', {
        message: 'Employee not found',
        error: 'The requested employee does not exist or has been deleted',
      });
    }

    // Update fields
    employee.name = name;
    employee.email = email;
    employee.phone = phone;
    employee.department = department;
    employee.designation = designation;
    employee.joiningDate = joiningDate;
    employee.salary = salary;
    employee.status = status;

    // Save updated employee
    await employee.save();

    console.log('✅ Employee updated successfully:', employee.employeeId);

    // Redirect to profile with success message
    res.redirect(`/employees/${employee._id}?success=Employee updated successfully`);
  } catch (error) {
    console.error('Update Employee Error:', error);

    // Duplicate email or validation error: show the form again with the message
    if (error.code === 11000 || error.name === 'ValidationError') {
      const original = await Employee.findById(req.params.id);
      const message =
        error.code === 11000
          ? 'Email already exists'
          : Object.values(error.errors).map((err) => err.message).join(', ');
      // Keep what the user typed, plus the id and employee ID the form needs
      return res.status(400).render('edit-employee', {
        title: `Edit ${original ? original.name : 'Employee'}`,
        employee: {
          ...req.body,
          _id: req.params.id,
          employeeId: original ? original.employeeId : '',
        },
        error: message,
      });
    }

    res.status(500).render('error', {
      message: 'Error updating employee',
      error: error.message,
    });
  }
};

/**
 * @desc    Soft delete employee
 * @route   DELETE /employees/:id
 */
exports.deleteEmployee = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json({ success: false, message: 'Employee not found' });
    }
    const employee = await Employee.findOne({
      _id: req.params.id,
      isDeleted: false,
    });

    if (!employee) {
      return res.status(404).json({
        success: false,
        message: 'Employee not found',
      });
    }

    // Perform soft delete
    await employee.softDelete();

    console.log('✅ Employee soft deleted:', employee.employeeId);

    res.json({
      success: true,
      message: 'Employee deleted successfully',
    });
  } catch (error) {
    console.error('Delete Employee Error:', error);
    res.status(500).json({
      success: false,
      message: 'Error deleting employee',
      error: error.message,
    });
  }
};

/**
 * @desc    Get employee statistics (API endpoint)
 * @route   GET /api/employees/stats
 */
exports.getEmployeeStats = async (req, res) => {
  try {
    const employees = await Employee.findActive();

    const stats = {
      total: employees.length,
      active: employees.filter((emp) => emp.status === 'Active').length,
      inactive: employees.filter((emp) => emp.status === 'Inactive').length,
      byDepartment: {},
    };

    // Group by department
    employees.forEach((emp) => {
      if (!stats.byDepartment[emp.department]) {
        stats.byDepartment[emp.department] = 0;
      }
      stats.byDepartment[emp.department]++;
    });

    res.json({
      success: true,
      data: stats,
    });
  } catch (error) {
    console.error('Get Stats Error:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching statistics',
      error: error.message,
    });
  }
};

/**
 * @desc    Download the employee list (with current filters) as an Excel file
 * @route   GET /employees/export
 */
exports.exportEmployees = async (req, res) => {
  try {
    const ExcelJS = require('exceljs');
    const employees = await Employee.find(buildFilter(req.query)).sort({ employeeId: 1 });

    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'Employee Hub';
    workbook.created = new Date();
    const sheet = workbook.addWorksheet('Employees', {
      views: [{ state: 'frozen', ySplit: 1 }],
    });

    sheet.columns = [
      { header: 'Employee ID', key: 'employeeId', width: 14 },
      { header: 'Name', key: 'name', width: 24 },
      { header: 'Email', key: 'email', width: 30 },
      { header: 'Phone', key: 'phone', width: 14 },
      { header: 'Department', key: 'department', width: 14 },
      { header: 'Designation', key: 'designation', width: 24 },
      { header: 'Joining Date', key: 'joiningDate', width: 14, style: { numFmt: 'dd-mmm-yyyy' } },
      { header: 'Salary (INR)', key: 'salary', width: 14, style: { numFmt: '#,##0' } },
      { header: 'Status', key: 'status', width: 11 },
    ];

    employees.forEach((emp) =>
      sheet.addRow({
        employeeId: emp.employeeId,
        name: emp.name,
        email: emp.email,
        phone: emp.phone,
        department: emp.department,
        designation: emp.designation,
        joiningDate: emp.joiningDate,
        salary: emp.salary,
        status: emp.status,
      })
    );

    // Header style: bold white text on navy
    const header = sheet.getRow(1);
    header.height = 22;
    header.eachCell((cell) => {
      cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF12263F' } };
      cell.alignment = { vertical: 'middle' };
    });

    // Colour the Status cells green (Active) or orange (Inactive)
    sheet.getColumn('status').eachCell((cell, rowNumber) => {
      if (rowNumber === 1) return;
      const active = cell.value === 'Active';
      cell.font = { bold: true, color: { argb: active ? 'FF0F6E56' : 'FF993C1D' } };
    });

    sheet.autoFilter = { from: 'A1', to: 'I1' };

    const date = new Date().toISOString().slice(0, 10);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader('Content-Disposition', `attachment; filename="employees-${date}.xlsx"`);
    await workbook.xlsx.write(res);
    res.end();
  } catch (error) {
    console.error('Export Error:', error);
    res.status(500).render('error', {
      message: 'Error exporting employees',
      error: error.message,
    });
  }
};
