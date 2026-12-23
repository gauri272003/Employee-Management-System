/**
 * Activity log: who changed what, and when
 */
const mongoose = require('mongoose');

const activityLogSchema = new mongoose.Schema(
  {
    actorName: { type: String, default: 'System' },
    actorEmail: { type: String, default: '' },
    actorRole: { type: String, default: '' },
    action: { type: String, required: true }, // e.g. "created", "approved"
    entity: { type: String, required: true }, // e.g. "Employee", "Leave"
    entityId: { type: String, default: '' },
    details: { type: String, default: '' },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

activityLogSchema.index({ createdAt: -1 });

module.exports = mongoose.model('ActivityLog', activityLogSchema);
