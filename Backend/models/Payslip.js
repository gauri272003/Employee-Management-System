/**
 * Monthly payslip with salary breakup and deductions
 */
const mongoose = require('mongoose');

const money = { type: Number, default: 0, min: 0 };

const payslipSchema = new mongoose.Schema(
  {
    employee: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', required: true },
    month: { type: String, required: true }, // "YYYY-MM"
    earnings: { basic: money, hra: money, special: money, bonus: money },
    deductions: { pf: money, professionalTax: money, incomeTax: money, unpaidLeave: money, other: money },
    workingDays: { type: Number, default: 0 },
    unpaidDays: { type: Number, default: 0 },
    gross: money,
    totalDeductions: money,
    net: money,
    generatedBy: { type: String, default: '' },
  },
  { timestamps: true }
);

payslipSchema.index({ employee: 1, month: 1 }, { unique: true });

// Work out totals from the parts
payslipSchema.pre('validate', function (next) {
  const sum = (o) => Object.values(o.toObject ? o.toObject() : o).reduce((a, b) => a + (Number(b) || 0), 0);
  this.gross = Math.round(sum(this.earnings));
  this.totalDeductions = Math.round(sum(this.deductions));
  this.net = Math.max(0, this.gross - this.totalDeductions);
  next();
});

module.exports = mongoose.model('Payslip', payslipSchema);
