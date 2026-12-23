/**
 * EMPLOYEE HUB - Express app setup
 * Builds the app (middleware, login, routes). server.js starts it.
 */

const express = require('express');
const path = require('path');
const crypto = require('crypto');
const methodOverride = require('method-override');
const cookieSession = require('cookie-session');
const authRoutes = require('./routes/authRoutes');
const employeeRoutes = require('./routes/employeeRoutes');
const featureRoutes = require('./routes/featureRoutes');
const { requireLogin } = require('./middleware/auth');

const app = express();
const isProduction = process.env.NODE_ENV === 'production';

// Render runs the app behind a proxy; needed for secure cookies
app.set('trust proxy', 1);

// Parse JSON & form data
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Allow PUT & DELETE from forms
app.use(methodOverride('_method'));

// Serve static files (CSS, JS, images) - public, no login needed
app.use(express.static(path.join(__dirname, '../frontend/public')));

// EJS views
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, '../frontend/views'));

// ============================================
// LOGIN SESSION (signed cookie)
// ============================================
let sessionSecret = process.env.SESSION_SECRET;
if (!sessionSecret) {
  // Without a fixed secret, everyone is logged out when the app restarts
  sessionSecret = crypto.randomBytes(32).toString('hex');
  console.warn('⚠️  SESSION_SECRET is not set: using a temporary one for this run');
}

app.use(
  cookieSession({
    name: 'eh_session',
    keys: [sessionSecret],
    maxAge: 8 * 60 * 60 * 1000, // 8 hours
    httpOnly: true,
    sameSite: 'lax',
    secure: isProduction,
  })
);

// ============================================
// ROUTES
// ============================================

// Login and logout pages (open to everyone)
app.use('/', authRoutes);

// Everything below needs a login
app.use(requireLogin);
app.use('/', employeeRoutes);
app.use('/', featureRoutes);

// ============================================
// 404 ERROR HANDLER
// ============================================
app.use((req, res) => {
  res.status(404).render('error', {
    message: 'Page Not Found',
    error: `The page ${req.url} does not exist`,
  });
});

// ============================================
// GLOBAL ERROR HANDLER
// ============================================
app.use((err, req, res, next) => {
  console.error('Server Error:', err.stack);
  res.status(500).render('error', {
    message: 'Something went wrong!',
    error: isProduction ? 'Internal Server Error' : err.message,
  });
});

module.exports = app;
