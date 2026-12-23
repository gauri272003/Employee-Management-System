/**
 * Activity log page: who changed what, and when
 */
const ActivityLog = require('../models/ActivityLog');

const escapeRegex = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

exports.list = async (req, res) => {
  try {
    const filter = {};
    const entities = await ActivityLog.distinct('entity');
    if (entities.includes(req.query.entity)) filter.entity = req.query.entity;
    if (req.query.q) {
      const p = escapeRegex(String(req.query.q).trim());
      filter.$or = [{ actorName: { $regex: p, $options: 'i' } }, { details: { $regex: p, $options: 'i' } }, { action: { $regex: p, $options: 'i' } }];
    }
    const logs = await ActivityLog.find(filter).sort({ createdAt: -1 }).limit(300);
    res.render('activity', {
      title: 'Activity Log',
      logs,
      entities: entities.sort(),
      filters: { entity: req.query.entity || '', q: req.query.q || '' },
    });
  } catch (error) {
    console.error('Activity Error:', error);
    res.status(500).render('error', { message: 'Error loading activity log', error: error.message });
  }
};
