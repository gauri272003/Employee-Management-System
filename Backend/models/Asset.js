/**
 * Company asset (laptop, ID card, ...) and who has it
 */
const mongoose = require('mongoose');

const ASSET_TYPES = ['Laptop', 'Desktop', 'Monitor', 'Phone', 'ID card', 'Access card', 'Headset', 'Other'];

const assetSchema = new mongoose.Schema(
  {
    tag: {
      type: String,
      trim: true,
      uppercase: true,
      required: [true, 'Asset tag is required'],
      unique: true,
      maxlength: 30,
    },
    type: { type: String, enum: ASSET_TYPES, required: true },
    name: { type: String, trim: true, required: [true, 'Asset name is required'], maxlength: 100 },
    serialNumber: { type: String, trim: true, maxlength: 60, default: '' },
    assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', default: null },
    assignedAt: { type: Date, default: null },
    status: { type: String, enum: ['available', 'assigned', 'retired'], default: 'available' },
    history: [
      {
        employee: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee' },
        employeeName: String,
        assignedAt: Date,
        returnedAt: Date,
      },
    ],
  },
  { timestamps: true }
);

assetSchema.index({ assignedTo: 1 });
assetSchema.statics.TYPES = ASSET_TYPES;

module.exports = mongoose.model('Asset', assetSchema);
