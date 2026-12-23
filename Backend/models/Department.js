/**
 * Department Model
 */
const mongoose = require('mongoose');

const departmentSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Department name is required'],
      trim: true,
      unique: true,
      minlength: [2, 'Department name must be at least 2 characters'],
      maxlength: [50, 'Department name cannot exceed 50 characters'],
    },
    description: { type: String, trim: true, maxlength: 200, default: '' },
    head: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', default: null },
  },
  { timestamps: true }
);

const DEFAULT_DEPARTMENTS = ['IT', 'HR', 'Finance', 'Marketing', 'Sales', 'Operations'];

// Create the default departments the first time the app runs
departmentSchema.statics.seedDefaults = async function () {
  if ((await this.countDocuments()) > 0) return;
  await this.insertMany(DEFAULT_DEPARTMENTS.map((name) => ({ name })));
  console.log('✅ Default departments created');
};

module.exports = mongoose.model('Department', departmentSchema);
