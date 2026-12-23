/**
 * Login / logout routes
 */

const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const Employee = require('../models/Employee');
const { logActivity } = require('../utils/activity');

const renderLogin = (res, status, data = {}) =>
  res.status(status).render('login', {
    error: null,
    email: '',
    next: '/',
    configured: true,
    ...data,
  });

// Show the login page
router.get('/login', (req, res) => {
  const next = auth.safeNextPath(req.query.next);
  if (req.session && req.session.user) return res.redirect(next);
  renderLogin(res, 200, { next, loggedOut: req.query.loggedOut === '1' });
});

// Check email and password
router.post('/login', async (req, res) => {
  const { email, password } = req.body;
  const next = auth.safeNextPath(req.body.next);
  const ip = req.ip;
  const cleanEmail = String(email || '').trim().toLowerCase();

  if (auth.isLockedOut(ip)) {
    return renderLogin(res, 429, {
      email,
      next,
      error: 'Too many failed attempts. Try again in 15 minutes.',
    });
  }

  try {
    let user = null;

    // 1. Main admin from env vars
    if (auth.checkEnvAdmin(cleanEmail, password)) {
      user = {
        id: null,
        name: process.env.ADMIN_NAME || 'Admin',
        email: cleanEmail,
        role: 'admin',
      };
    } else if (cleanEmail) {
      // 2. Employee account
      const employee = await Employee.findOne({ email: cleanEmail, isDeleted: false }).select('+passwordHash');
      if (employee && employee.status === 'Active' && (await employee.checkPassword(password))) {
        user = {
          id: String(employee._id),
          name: employee.name,
          email: employee.email,
          role: employee.role || 'employee',
          employeeId: employee.employeeId,
        };
      }
    }

    if (!user) {
      auth.recordFailedLogin(ip);
      return renderLogin(res, 401, { email, next, error: 'Wrong email or password.' });
    }

    auth.clearFailedLogins(ip);
    req.session.user = user;
    await logActivity(req, 'signed in', 'Session', user.id || '', user.email);
    res.redirect(next);
  } catch (error) {
    console.error('Login error:', error);
    renderLogin(res, 500, { email, next, error: 'Something went wrong. Try again.' });
  }
});

// Log out
router.post('/logout', (req, res) => {
  req.session = null;
  res.redirect('/login?loggedOut=1');
});

module.exports = router;
