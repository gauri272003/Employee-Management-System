/**
 * MongoDB Database Connection Configuration
 * Uses Mongoose to connect to MongoDB
 */

const mongoose = require('mongoose');

/**
 * Connect to MongoDB database
 * @returns {Promise} MongoDB connection promise
 */
const connectDB = async () => {
  try {
    // Connection options
    const options = {
    };

    // Connect to MongoDB
    const conn = await mongoose.connect(process.env.MONGODB_URI, options);

    console.log(`✅ MongoDB Connected Successfully`);
    console.log(`   Host: ${conn.connection.host}`);
    console.log(`   Database: ${conn.connection.name}`);
    console.log(`   Port: ${conn.connection.port}`);

    // Bring database indexes in line with the Employee model
    // (replaces the old unique indexes that blocked reusing deleted IDs and emails)
    await require('../models/Employee').syncIndexes();
    console.log('✅ Database indexes up to date');

    // First run: add the standard departments
    await require('../models/Department').seedDefaults();

    // Older employee records (from before roles and leave) get the defaults
    const Employee = require('../models/Employee');
    await Employee.updateMany({ role: { $exists: false } }, { $set: { role: 'employee' } });
    await Employee.updateMany(
      { leaveBalance: { $exists: false } },
      { $set: { leaveBalance: { casual: 12, sick: 8, earned: 15 } } }
    );
  } catch (error) {
    console.error(`❌ MongoDB Connection Error: ${error.message}`);
    // Exit process with failure
    process.exit(1);
  }
};

// Handle MongoDB connection events
mongoose.connection.on('disconnected', () => {
  console.log('⚠️  MongoDB Disconnected');
});

mongoose.connection.on('error', (err) => {
  console.error(`❌ MongoDB Error: ${err.message}`);
});

module.exports = connectDB;
