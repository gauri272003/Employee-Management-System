/**
 * Write one line to the activity log. Never throws: logging must not break a request.
 */
const ActivityLog = require('../models/ActivityLog');

const logActivity = async (req, action, entity, entityId = '', details = '') => {
  try {
    const user = (req.session && req.session.user) || {};
    await ActivityLog.create({
      actorName: user.name || 'System',
      actorEmail: user.email || '',
      actorRole: user.role || '',
      action,
      entity,
      entityId: entityId ? String(entityId) : '',
      details,
    });
  } catch (error) {
    console.error('Activity log error:', error.message);
  }
};

module.exports = { logActivity };
