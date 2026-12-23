/**
 * Company holiday
 */
const mongoose = require('mongoose');

const holidaySchema = new mongoose.Schema(
  {
    date: { type: String, required: true, unique: true }, // "YYYY-MM-DD"
    name: { type: String, trim: true, required: [true, 'Holiday name is required'], maxlength: 80 },
    optional: { type: Boolean, default: false },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Holiday', holidaySchema);
