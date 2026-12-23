/**
 * Login and role helpers
 *
 * Two kinds of accounts can sign in:
 *  - The main admin, from env vars ADMIN_EMAIL / ADMIN_PASSWORD (no database record)
 *  - Employees that HR or the admin gave a password (role: admin, hr, manager or employee)
 */

const crypto = require('crypto');

// ============================================
// Roles and what each one can do
// ============================================
const ROLES = ['admin', 'hr', 'manager', 'employee'];
const ROLE_LABELS = { admin: 'Admin', hr: 'HR', manager: 'Manager', employee: 'Employee' };

const PERMISSIONS = {
  manageEmployees: ['admin', 'hr'], // add, edit, deactivate, set logins
  viewAllEmployees: ['admin', 'hr'],
  viewTeam: ['admin', 'hr', 'manager'],
  manageDepartments: ['admin', 'hr'],
  manageAttendance: ['admin', 'hr'],
  approveLeave: ['admin', 'hr', 'manager'],
  managePayroll: ['admin', 'hr'],
  manageDocuments: ['admin', 'hr'],
  manageHolidays: ['admin', 'hr'],
  viewReports: ['admin', 'hr'],
  manageExit: ['admin', 'hr'],
  approveExit: ['admin', 'hr', 'manager'],
  manageAssets: ['admin', 'hr'],
  viewActivity: ['admin'],
  assignTopRoles: ['admin'], // give someone the admin or HR role
};

const can = (user, permission) =>
  Boolean(user && PERMISSIONS[permission] && PERMISSIONS[permission].includes(user.role));

// ============================================
// Main admin from env vars
// ============================================
const safeEqual = (a, b) => {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
};

const isLoginConfigured = () => Boolean(process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD);

const checkEnvAdmin = (email, password) => {
  if (!isLoginConfigured()) return false;
  const emailOk = safeEqual(
    String(email || '').trim().toLowerCase(),
    process.env.ADMIN_EMAIL.trim().toLowerCase()
  );
  const passwordOk = safeEqual(password || '', process.env.ADMIN_PASSWORD);
  return emailOk && passwordOk;
};

// Keep the old name used by earlier code
const checkCredentials = checkEnvAdmin;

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
// Middleware
// ============================================
const wantsHtml = (req) => req.method === 'GET' && req.accepts('html');

// Block pages unless someone is logged in; share the user with all views.
// Employee accounts are re-checked on every request, so a role change or
// deactivation takes effect at once.
const requireLogin = async (req, res, next) => {
  let user = req.session && req.session.user;
  if (user && user.id) {
    try {
      const Employee = require('../models/Employee');
      const emp = await Employee.findOne({ _id: user.id, isDeleted: false, status: 'Active' }).select(
        'name email role employeeId'
      );
      if (!emp) {
        req.session = null;
        user = null;
      } else {
        user = { id: String(emp._id), name: emp.name, email: emp.email, role: emp.role, employeeId: emp.employeeId };
        req.session.user = user;
      }
    } catch (error) {
      return next(error);
    }
  }
  if (user) {
    req.user = user;
    res.locals.user = user;
    res.locals.admin = user; // older views use "admin"
    res.locals.can = (permission) => can(user, permission);
    res.locals.roleLabel = ROLE_LABELS[user.role] || user.role;
    res.locals.currentPath = req.path;
    return next();
  }
  if (wantsHtml(req)) {
    return res.redirect(`/login?next=${encodeURIComponent(req.originalUrl)}`);
  }
  return res.status(401).json({ success: false, message: 'Please log in first' });
};

// Allow only users with this permission
const requirePermission = (permission) => (req, res, next) => {
  if (can(req.user, permission)) return next();
  // fetch() calls (DELETE buttons) get JSON; pages and forms get the error page
  if (req.method !== 'DELETE' && req.accepts('html')) {
    return res.status(403).render('error', {
      message: 'Access denied',
      error: "Your role doesn't allow this page.",
    });
  }
  return res.status(403).json({ success: false, message: "Your role doesn't allow this action" });
};

// Pages that only make sense for people with an employee record (not the env admin)
const requireEmployeeAccount = (req, res, next) => {
  if (req.user && req.user.id) return next();
  return res.status(403).render('error', {
    message: 'Not available for this account',
    error: 'The main admin account has no employee record. Sign in with an employee account to use this page.',
  });
};

module.exports = {
  ROLES,
  ROLE_LABELS,
  PERMISSIONS,
  can,
  isLoginConfigured,
  checkEnvAdmin,
  checkCredentials,
  isLockedOut,
  recordFailedLogin,
  clearFailedLogins,
  safeNextPath,
  requireLogin,
  requirePermission,
  requireEmployeeAccount,
};
