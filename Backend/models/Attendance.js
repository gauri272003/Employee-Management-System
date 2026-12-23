/**
 * Attendance: one record per employee per day
 */
const mongoose = require('mongoose');

const attendanceSchema = new mongoose.Schema(
  {
    employee: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', required: true },
    date: { type: String, required: true }, // "YYYY-MM-DD" in company time zone
    checkIn: { type: Date, default: null },
    checkOut: { type: Date, default: null },
    note: { type: String, trim: true, maxlength: 200, default: '' },
  },
  { timestamps: true }
);

attendanceSchema.index({ employee: 1, date: 1 }, { unique: true });
attendanceSchema.index({ date: 1 });

// Hours worked, rounded to 0.1
attendanceSchema.virtual('hours').get(function () {
  if (!this.checkIn || !this.checkOut) return null;
  return Math.round(((this.checkOut - this.checkIn) / 36e5) * 10) / 10;
});

module.exports = mongoose.model('Attendance', attendanceSchema);
