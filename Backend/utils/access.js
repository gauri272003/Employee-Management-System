/**
 * Who can see which employees
 */
const mongoose = require('mongoose');
const Employee = require('../models/Employee');
const { can } = require('../middleware/auth');

const isId = (id) => mongoose.isValidObjectId(id);

// Ids of the people who report to this user
const teamIds = async (user) => {
  if (!user || !user.id) return [];
  const team = await Employee.find({ manager: user.id, isDeleted: false }).select('_id');
  return team.map((e) => e._id);
};

// MongoDB filter for the employees this user may see
const visibleEmployeeFilter = async (user) => {
  if (can(user, 'viewAllEmployees')) return { isDeleted: false };
  if (!user.id) return { _id: null }; // nobody
  if (user.role === 'manager') {
    return { isDeleted: false, $or: [{ manager: user.id }, { _id: user.id }] };
  }
  return { isDeleted: false, _id: user.id };
};

// Ids of the employees this user may see (for filtering other records)
const visibleEmployeeIds = async (user) => {
  if (can(user, 'viewAllEmployees')) return null; // null = everyone
  const list = await Employee.find(await visibleEmployeeFilter(user)).select('_id');
  return list.map((e) => e._id);
};

// Can this user open this employee's details?
const canViewEmployee = (user, employee) => {
  if (!user || !employee) return false;
  if (can(user, 'viewAllEmployees')) return true;
  if (user.id && String(employee._id) === String(user.id)) return true;
  return user.role === 'manager' && employee.manager && String(employee.manager._id || employee.manager) === String(user.id);
};

// Is this user the employee's manager?
const isManagerOf = (user, employee) =>
  Boolean(user && user.id && employee && employee.manager && String(employee.manager._id || employee.manager) === String(user.id));

module.exports = { isId, teamIds, visibleEmployeeFilter, visibleEmployeeIds, canViewEmployee, isManagerOf };
