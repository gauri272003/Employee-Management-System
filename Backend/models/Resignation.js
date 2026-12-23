/**
 * Exit management: resignation -> manager approval -> department clearance
 * -> asset return -> final settlement -> relieving and experience letters
 */
const mongoose = require('mongoose');

const CLEARANCE_DEPTS = ['IT', 'Finance', 'HR', 'Admin'];
const STAGES = {
  pending_manager: 'Waiting for manager',
  rejected: 'Rejected',
  withdrawn: 'Withdrawn',
  clearance: 'Department clearance',
  settlement: 'Final settlement',
  completed: 'Completed',
};

const resignationSchema = new mongoose.Schema(
  {
    employee: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', required: true },
    reason: { type: String, trim: true, required: [true, 'Reason is required'], maxlength: 1000 },
    requestedLastDay: { type: String, required: true }, // "YYYY-MM-DD"
    lastWorkingDay: { type: String, default: '' }, // agreed date
    status: { type: String, enum: Object.keys(STAGES), default: 'pending_manager' },
    managerDecisionBy: { type: String, default: '' },
    managerComment: { type: String, trim: true, maxlength: 300, default: '' },
    clearance: [
      {
        department: { type: String, enum: CLEARANCE_DEPTS },
        cleared: { type: Boolean, default: false },
        clearedBy: { type: String, default: '' },
        clearedAt: { type: Date, default: null },
        note: { type: String, trim: true, maxlength: 200, default: '' },
      },
    ],
    settlement: {
      pendingSalary: { type: Number, default: 0, min: 0 },
      leaveEncashment: { type: Number, default: 0, min: 0 },
      bonus: { type: Number, default: 0, min: 0 },
      deductions: { type: Number, default: 0, min: 0 },
      total: { type: Number, default: 0 },
      settledBy: { type: String, default: '' },
      settledAt: { type: Date, default: null },
    },
    completedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

resignationSchema.index({ employee: 1, createdAt: -1 });
resignationSchema.index({ status: 1 });

resignationSchema.statics.CLEARANCE_DEPTS = CLEARANCE_DEPTS;
resignationSchema.statics.STAGES = STAGES;

// Is this resignation still in progress?
resignationSchema.virtual('isOpen').get(function () {
  return ['pending_manager', 'clearance', 'settlement'].includes(this.status);
});

module.exports = mongoose.model('Resignation', resignationSchema);
