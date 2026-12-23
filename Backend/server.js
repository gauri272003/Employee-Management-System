/**
 * EMPLOYEE HUB - EMPLOYEE MANAGEMENT SYSTEM
 * Main Server File - Entry Point
 */

// ============================================
// LOAD ENVIRONMENT VARIABLES
// ============================================
require('dotenv').config({ path: require('path').join(__dirname, '.env') });

const connectDB = require('./config/db');
const app = require('./app');

// ============================================
// CONNECT DATABASE
// ============================================
connectDB();

// ============================================
// START SERVER
// ============================================
const PORT = process.env.PORT || 3000;

const server = app.listen(PORT, () => {
  console.log('╔════════════════════════════════════════════════╗');
  console.log('║   EMPLOYEE HUB                                 ║');
  console.log('╚════════════════════════════════════════════════╝');
  console.log('');
  console.log(`🚀 Server running in ${process.env.NODE_ENV || 'development'} mode`);
  console.log(`🌐 Server URL: http://localhost:${PORT}`);
  console.log(`📅 Started at: ${new Date().toLocaleString()}`);
  if (!process.env.ADMIN_EMAIL || !process.env.ADMIN_PASSWORD) {
    console.warn('⚠️  ADMIN_EMAIL / ADMIN_PASSWORD are not set: nobody can log in yet');
  }
  console.log('');
  console.log('Press Ctrl+C to stop the server');
  console.log('═══════════════════════════════════════════════════');
});

// ============================================
// HANDLE UNHANDLED PROMISE REJECTIONS
// ============================================
process.on('unhandledRejection', (err) => {
  console.error('❌ Unhandled Rejection:', err.message);
  server.close(() => process.exit(1));
});
