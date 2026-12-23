/**
 * Asset tracking: laptops, ID cards, ... and who has them
 */
const mongoose = require('mongoose');
const Asset = require('../models/Asset');
const Employee = require('../models/Employee');
const { logActivity } = require('../utils/activity');

const go = (res, type, msg) => res.redirect(`/assets?${type}=${encodeURIComponent(msg)}`);

exports.list = async (req, res) => {
  try {
    const filter = {};
    if (['available', 'assigned', 'retired'].includes(req.query.status)) filter.status = req.query.status;
    if (Asset.TYPES.includes(req.query.type)) filter.type = req.query.type;
    const [assets, employees, counts] = await Promise.all([
      Asset.find(filter).populate('assignedTo', 'name employeeId').sort({ tag: 1 }),
      Employee.find({ isDeleted: false, status: 'Active' }).select('name employeeId').sort({ name: 1 }),
      Asset.aggregate([{ $group: { _id: '$status', n: { $sum: 1 } } }]),
    ]);
    res.render('assets', {
      title: 'Assets',
      assets,
      employees,
      types: Asset.TYPES,
      counts: Object.fromEntries(counts.map((c) => [c._id, c.n])),
      filters: { status: req.query.status || '', type: req.query.type || '' },
      success: req.query.success,
      error: req.query.error,
    });
  } catch (error) {
    console.error('Assets Error:', error);
    res.status(500).render('error', { message: 'Error loading assets', error: error.message });
  }
};

exports.create = async (req, res) => {
  try {
    const asset = await Asset.create({
      tag: req.body.tag,
      type: req.body.type,
      name: req.body.name,
      serialNumber: req.body.serialNumber,
    });
    await logActivity(req, 'created', 'Asset', asset._id, `${asset.tag} ${asset.name}`);
    go(res, 'success', `Asset ${asset.tag} added`);
  } catch (error) {
    go(res, 'error', error.code === 11000 ? 'That asset tag is already used' : error.name === 'ValidationError' ? Object.values(error.errors).map((e) => e.message).join(', ') : 'Could not add asset');
  }
};

const loadAsset = (id) => (mongoose.isValidObjectId(id) ? Asset.findById(id) : null);

exports.assign = async (req, res) => {
  try {
    const asset = await loadAsset(req.params.id);
    if (!asset) return go(res, 'error', 'Asset not found');
    if (asset.status !== 'available') return go(res, 'error', `${asset.tag} is not available`);
    if (!mongoose.isValidObjectId(req.body.employee)) return go(res, 'error', 'Choose an employee');
    const employee = await Employee.findOne({ _id: req.body.employee, isDeleted: false, status: 'Active' });
    if (!employee) return go(res, 'error', 'Employee not found');
    asset.assignedTo = employee._id;
    asset.assignedAt = new Date();
    asset.status = 'assigned';
    asset.history.push({ employee: employee._id, employeeName: employee.name, assignedAt: asset.assignedAt });
    await asset.save();
    await logActivity(req, 'assigned', 'Asset', asset._id, `${asset.tag} to ${employee.name}`);
    go(res, 'success', `${asset.tag} assigned to ${employee.name}`);
  } catch (error) {
    go(res, 'error', 'Could not assign asset');
  }
};

exports.returnAsset = async (req, res) => {
  try {
    const asset = await loadAsset(req.params.id);
    if (!asset || asset.status !== 'assigned') return go(res, 'error', 'Asset is not assigned');
    const open = asset.history.find((h) => String(h.employee) === String(asset.assignedTo) && !h.returnedAt);
    if (open) open.returnedAt = new Date();
    asset.assignedTo = null;
    asset.assignedAt = null;
    asset.status = 'available';
    await asset.save();
    await logActivity(req, 'returned', 'Asset', asset._id, asset.tag);
    go(res, 'success', `${asset.tag} returned`);
  } catch (error) {
    go(res, 'error', 'Could not return asset');
  }
};

exports.retire = async (req, res) => {
  const asset = await loadAsset(req.params.id);
  if (!asset) return go(res, 'error', 'Asset not found');
  if (asset.status === 'assigned') return go(res, 'error', 'Get the asset back before retiring it');
  asset.status = asset.status === 'retired' ? 'available' : 'retired';
  await asset.save();
  await logActivity(req, asset.status === 'retired' ? 'retired' : 'restored', 'Asset', asset._id, asset.tag);
  go(res, 'success', `${asset.tag} ${asset.status === 'retired' ? 'retired' : 'back in stock'}`);
};
