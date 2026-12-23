/**
 * Admin login helpers
 * The admin email and password come from environment variables
 * (ADMIN_EMAIL, ADMIN_PASSWORD), so no password is stored in the code or database.
 */

const crypto = require('crypto');

// Compare two strings in constant time (hash first so lengths match)
const safeEqual = (a, b) => {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
};

const isLoginConfigured = () =>
  Boolean(process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD);

const checkCredentials = (email, password) => {
  if (!isLoginConfigured()) return false;
  const emailOk = safeEqual(
    String(email || '').trim().toLowerCase(),
    process.env.ADMIN_EMAIL.trim().toLowerCase()
  );
  const passwordOk = safeEqual(password || '', process.env.ADMIN_PASSWORD);
  return emailOk && passwordOk;
};

// ============================================
// Simple limit on failed logins: 5 tries per 15 minutes per IP
// ============================================
const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILS = 5;
const failedLogins = new Map();

const isLockedOut = (ip) => {
  const entry = failedLogins.get(ip);
  if (!entry) return false;
  if (Date.now() - entry.first > WINDOW_MS) {
    failedLogins.delete(ip);
    return false;
  }
  return entry.count >= MAX_FAILS;
};

const recordFailedLogin = (ip) => {
  const entry = failedLogins.get(ip);
  if (!entry || Date.now() - entry.first > WINDOW_MS) {
    failedLogins.set(ip, { count: 1, first: Date.now() });
  } else {
    entry.count += 1;
  }
};

const clearFailedLogins = (ip) => failedLogins.delete(ip);

// Only allow redirects to pages on this site (blocks "//evil.com")
const safeNextPath = (next) =>
  typeof next === 'string' && next.startsWith('/') && !next.startsWith('//') ? next : '/';

// ============================================
// Middleware: block pages unless the admin is logged in
// ============================================
const requireLogin = (req, res, next) => {
  if (req.session && req.session.admin) {
    res.locals.admin = req.session.admin;
    return next();
  }

  // Page visits go to the login page; API calls get a 401
  if (req.method === 'GET' && req.accepts('html')) {
    return res.redirect(`/login?next=${encodeURIComponent(req.originalUrl)}`);
  }
  return res.status(401).json({ success: false, message: 'Please log in first' });
};

module.exports = {
  isLoginConfigured,
  checkCredentials,
  isLockedOut,
  recordFailedLogin,
  clearFailedLogins,
  safeNextPath,
  requireLogin,
};
