/**
 * Holiday calendar and announcements
 */
const mongoose = require('mongoose');
const Holiday = require('../models/Holiday');
const Announcement = require('../models/Announcement');
const { can } = require('../middleware/auth');
const { logActivity } = require('../utils/activity');
const { dayKey, isValidDayKey } = require('../utils/dates');

const go = (res, type, msg) => res.redirect(`/calendar?${type}=${encodeURIComponent(msg)}`);

exports.page = async (req, res) => {
  try {
    const year = /^\d{4}$/.test(req.query.year || '') ? req.query.year : dayKey().slice(0, 4);
    const [holidays, announcements] = await Promise.all([
      Holiday.find({ date: { $gte: `${year}-01-01`, $lte: `${year}-12-31` } }).sort({ date: 1 }),
      Announcement.find().sort({ pinned: -1, createdAt: -1 }).limit(50),
    ]);
    res.render('calendar', {
      title: 'Holidays & Announcements',
      year: Number(year),
      holidays,
      announcements,
      today: dayKey(),
      canManage: can(req.user, 'manageHolidays'),
      success: req.query.success,
      error: req.query.error,
    });
  } catch (error) {
    console.error('Calendar Error:', error);
    res.status(500).render('error', { message: 'Error loading calendar', error: error.message });
  }
};

exports.addHoliday = async (req, res) => {
  try {
    if (!isValidDayKey(req.body.date)) return go(res, 'error', 'Choose a valid date');
    const h = await Holiday.create({ date: req.body.date, name: req.body.name, optional: req.body.optional === 'on' });
    await logActivity(req, 'created', 'Holiday', h._id, `${h.date} ${h.name}`);
    go(res, 'success', `Holiday "${h.name}" added`);
  } catch (error) {
    go(res, 'error', error.code === 11000 ? 'There is already a holiday on that date' : error.name === 'ValidationError' ? Object.values(error.errors).map((e) => e.message).join(', ') : 'Could not add holiday');
  }
};

exports.removeHoliday = async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return go(res, 'error', 'Holiday not found');
  const h = await Holiday.findByIdAndDelete(req.params.id);
  if (h) await logActivity(req, 'deleted', 'Holiday', h._id, `${h.date} ${h.name}`);
  go(res, 'success', 'Holiday removed');
};

exports.addAnnouncement = async (req, res) => {
  try {
    const a = await Announcement.create({
      title: req.body.title,
      body: req.body.body,
      pinned: req.body.pinned === 'on',
      postedBy: req.user.name,
    });
    await logActivity(req, 'posted', 'Announcement', a._id, a.title);
    go(res, 'success', 'Announcement posted');
  } catch (error) {
    go(res, 'error', error.name === 'ValidationError' ? Object.values(error.errors).map((e) => e.message).join(', ') : 'Could not post announcement');
  }
};

exports.removeAnnouncement = async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return go(res, 'error', 'Announcement not found');
  const a = await Announcement.findByIdAndDelete(req.params.id);
  if (a) await logActivity(req, 'deleted', 'Announcement', a._id, a.title);
  go(res, 'success', 'Announcement removed');
};
