/**
 * Employee Mongoose Model
 * Defines schema and validation rules for Employee documents
 */

const mongoose = require('mongoose');

// Employee Schema Definition
const employeeSchema = new mongoose.Schema(
  {
    // Full name of employee
    name: {
      type: String,
      required: [true, 'Employee name is required'],
      trim: true,
      minlength: [3, 'Name must be at least 3 characters long'],
      maxlength: [100, 'Name cannot exceed 100 characters'],
    },

    // Unique employee ID
    employeeId: {
      type: String,
      required: [true, 'Employee ID is required'],
      trim: true,
      uppercase: true,
      match: [/^[A-Z0-9]+$/, 'Employee ID must contain only letters and numbers'],
    },

    // Email address
    email: {
      type: String,
      required: [true, 'Email is required'],
      lowercase: true,
      trim: true,
      match: [
        /^[^\s@]+@[^\s@]+\.[A-Za-z]{2,}$/,
        'Please provide a valid email address',
      ],
    },

    // Phone number
    phone: {
      type: String,
      required: [true, 'Phone number is required'],
      trim: true,
      match: [/^[0-9]{10}$/, 'Please provide a valid 10-digit phone number'],
    },

    // Department (must match a name in the Department collection)
    department: {
      type: String,
      required: [true, 'Department is required'],
      trim: true,
    },

    // Designation/Job Title
    designation: {
      type: String,
      required: [true, 'Designation is required'],
      trim: true,
      minlength: [2, 'Designation must be at least 2 characters long'],
      maxlength: [100, 'Designation cannot exceed 100 characters'],
    },

    // Date of joining
    joiningDate: {
      type: Date,
      required: [true, 'Joining date is required'],
      validate: {
        validator: function (value) {
          // Joining date cannot be in the future
          return value <= new Date();
        },
        message: 'Joining date cannot be in the future',
      },
    },

    // Salary
    salary: {
      type: Number,
      required: [true, 'Salary is required'],
      min: [0, 'Salary cannot be negative'],
      max: [100000000, 'Salary seems too high'],
    },

    // Employment status
    status: {
      type: String,
      enum: {
        values: ['Active', 'Inactive'],
        message: '{VALUE} is not a valid status',
      },
      default: 'Active',
    },

    // What this person can do in the app
    role: {
      type: String,
      enum: {
        values: ['admin', 'hr', 'manager', 'employee'],
        message: '{VALUE} is not a valid role',
      },
      default: 'employee',
    },

    // Reporting manager (another employee)
    manager: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Employee',
      default: null,
    },

    // Login password (bcrypt hash). Empty = this employee cannot log in yet
    passwordHash: {
      type: String,
      select: false,
    },

    // Leave days left this year
    leaveBalance: {
      casual: { type: Number, default: 12, min: 0 },
      sick: { type: Number, default: 8, min: 0 },
      earned: { type: Number, default: 15, min: 0 },
    },

    // Soft delete flag - DO NOT permanently delete records
    isDeleted: {
      type: Boolean,
      default: false,
      select: true, // Always include in queries
    },
  },
  {
    // Automatically add createdAt and updatedAt timestamps
    timestamps: true,
  }
);

// Index for faster queries
// Employee ID and email must be unique among employees that are not deleted,
// so a deleted employee's ID or email can be used again
employeeSchema.index(
  { employeeId: 1 },
  { unique: true, partialFilterExpression: { isDeleted: false } }
);
employeeSchema.index(
  { email: 1 },
  { unique: true, partialFilterExpression: { isDeleted: false } }
);
employeeSchema.index({ isDeleted: 1 });

// Virtual field to format salary
employeeSchema.virtual('formattedSalary').get(function () {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
  }).format(this.salary);
});

// Virtual field to calculate tenure
employeeSchema.virtual('tenure').get(function () {
  const years = Math.floor(
    (new Date() - this.joiningDate) / (365.25 * 24 * 60 * 60 * 1000)
  );
  const months = Math.floor(
    ((new Date() - this.joiningDate) % (365.25 * 24 * 60 * 60 * 1000)) /
      (30.44 * 24 * 60 * 60 * 1000)
  );
  return `${years} years, ${months} months`;
});

// Pre-save middleware to uppercase employeeId
employeeSchema.pre('save', function (next) {
  if (this.employeeId) {
    this.employeeId = this.employeeId.toUpperCase();
  }
  next();
});

// Set / check the login password
const bcrypt = require('bcryptjs');
employeeSchema.methods.setPassword = async function (plain) {
  this.passwordHash = await bcrypt.hash(String(plain), 10);
};
employeeSchema.methods.checkPassword = function (plain) {
  if (!this.passwordHash) return Promise.resolve(false);
  return bcrypt.compare(String(plain || ''), this.passwordHash);
};

// Instance method to soft delete employee
employeeSchema.methods.softDelete = function () {
  this.isDeleted = true;
  this.status = 'Inactive';
  return this.save();
};

// Instance method to restore soft deleted employee
employeeSchema.methods.restore = function () {
  this.isDeleted = false;
  return this.save();
};

// Static method to find active employees only
employeeSchema.statics.findActive = function () {
  return this.find({ isDeleted: false });
};

// Static method to find by employee ID
employeeSchema.statics.findByEmployeeId = function (empId) {
  return this.findOne({ employeeId: empId.toUpperCase(), isDeleted: false });
};

// Export Employee model
module.exports = mongoose.model('Employee', employeeSchema);
