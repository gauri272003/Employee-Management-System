/**
 * Departments: list with headcount, add, rename, set head, delete (only when empty)
 */
const mongoose = require('mongoose');
const Department = require('../models/Department');
const Employee = require('../models/Employee');
const { logActivity } = require('../utils/activity');

const back = (res, type, msg) => res.redirect(`/departments?${type}=${encodeURIComponent(msg)}`);

exports.list = async (req, res) => {
  try {
    const [departments, counts, people] = await Promise.all([
      Department.find().populate('head', 'name designation').sort({ name: 1 }),
      Employee.aggregate([
        { $match: { isDeleted: false } },
        { $group: { _id: '$department', total: { $sum: 1 }, active: { $sum: { $cond: [{ $eq: ['$status', 'Active'] }, 1, 0] } } } },
      ]),
      Employee.find({ isDeleted: false, status: 'Active' }).select('name designation department').sort({ name: 1 }),
    ]);
    const countMap = Object.fromEntries(counts.map((c) => [c._id, c]));
    res.render('departments', {
      title: 'Departments',
      departments,
      countMap,
      people,
      success: req.query.success,
      error: req.query.error,
    });
  } catch (error) {
    console.error('Departments Error:', error);
    res.status(500).render('error', { message: 'Error loading departments', error: error.message });
  }
};

exports.create = async (req, res) => {
  try {
    const dept = await Department.create({
      name: req.body.name,
      description: req.body.description,
      head: mongoose.isValidObjectId(req.body.head) ? req.body.head : null,
    });
    await logActivity(req, 'created', 'Department', dept._id, dept.name);
    back(res, 'success', `Department "${dept.name}" added`);
  } catch (error) {
    const msg = error.code === 11000 ? 'A department with that name already exists'
      : error.name === 'ValidationError' ? Object.values(error.errors).map((e) => e.message).join(', ')
      : 'Could not add department';
    back(res, 'error', msg);
  }
};

exports.update = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return back(res, 'error', 'Department not found');
    const dept = await Department.findById(req.params.id);
    if (!dept) return back(res, 'error', 'Department not found');
    const oldName = dept.name;
    dept.name = req.body.name;
    dept.description = req.body.description || '';
    dept.head = mongoose.isValidObjectId(req.body.head) ? req.body.head : null;
    await dept.save();
    // Keep employees pointing at the renamed department
    if (oldName !== dept.name) {
      await Employee.updateMany({ department: oldName }, { $set: { department: dept.name } });
    }
    await logActivity(req, 'updated', 'Department', dept._id, oldName === dept.name ? dept.name : `${oldName} -> ${dept.name}`);
    back(res, 'success', `Department "${dept.name}" saved`);
  } catch (error) {
    const msg = error.code === 11000 ? 'A department with that name already exists'
      : error.name === 'ValidationError' ? Object.values(error.errors).map((e) => e.message).join(', ')
      : 'Could not save department';
    back(res, 'error', msg);
  }
};

exports.remove = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return back(res, 'error', 'Department not found');
    const dept = await Department.findById(req.params.id);
    if (!dept) return back(res, 'error', 'Department not found');
    const inUse = await Employee.countDocuments({ department: dept.name, isDeleted: false });
    if (inUse > 0) return back(res, 'error', `Move the ${inUse} employee(s) out of "${dept.name}" before deleting it`);
    await dept.deleteOne();
    await logActivity(req, 'deleted', 'Department', dept._id, dept.name);
    back(res, 'success', `Department "${dept.name}" deleted`);
  } catch (error) {
    back(res, 'error', 'Could not delete department');
  }
};
