/**
 * Login / logout routes
 */

const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');

const renderLogin = (res, status, data = {}) =>
  res.status(status).render('login', {
    error: null,
    email: '',
    next: '/',
    configured: auth.isLoginConfigured(),
    ...data,
  });

// Show the login page
router.get('/login', (req, res) => {
  const next = auth.safeNextPath(req.query.next);
  if (req.session && req.session.admin) return res.redirect(next);
  renderLogin(res, 200, { next, loggedOut: req.query.loggedOut === '1' });
});

// Check email and password
router.post('/login', (req, res) => {
  const { email, password } = req.body;
  const next = auth.safeNextPath(req.body.next);
  const ip = req.ip;

  if (!auth.isLoginConfigured()) {
    return renderLogin(res, 503, { email, next });
  }

  if (auth.isLockedOut(ip)) {
    return renderLogin(res, 429, {
      email,
      next,
      error: 'Too many failed attempts. Try again in 15 minutes.',
    });
  }

  if (!auth.checkCredentials(email, password)) {
    auth.recordFailedLogin(ip);
    return renderLogin(res, 401, { email, next, error: 'Wrong email or password.' });
  }

  auth.clearFailedLogins(ip);
  const cleanEmail = String(email).trim().toLowerCase();
  req.session.admin = {
    email: cleanEmail,
    name: process.env.ADMIN_NAME || 'Admin',
  };
  res.redirect(next);
});

// Log out
router.post('/logout', (req, res) => {
  req.session = null;
  res.redirect('/login?loggedOut=1');
});

module.exports = router;
