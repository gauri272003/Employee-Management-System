/**
 * Leave request: employee applies, manager/HR approves or rejects
 */
const mongoose = require('mongoose');

const LEAVE_TYPES = { casual: 'Casual leave', sick: 'Sick leave', earned: 'Earned leave', unpaid: 'Unpaid leave' };

const leaveSchema = new mongoose.Schema(
  {
    employee: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', required: true },
    type: { type: String, enum: Object.keys(LEAVE_TYPES), required: true },
    from: { type: String, required: true }, // "YYYY-MM-DD"
    to: { type: String, required: true },
    days: { type: Number, required: true, min: 0.5 },
    reason: { type: String, trim: true, required: [true, 'Reason is required'], maxlength: 500 },
    status: { type: String, enum: ['pending', 'approved', 'rejected', 'cancelled'], default: 'pending' },
    decidedBy: { type: String, default: '' },
    decidedAt: { type: Date, default: null },
    comment: { type: String, trim: true, maxlength: 300, default: '' },
  },
  { timestamps: true }
);

leaveSchema.index({ employee: 1, from: 1 });
leaveSchema.index({ status: 1 });

leaveSchema.statics.TYPES = LEAVE_TYPES;

module.exports = mongoose.model('Leave', leaveSchema);
