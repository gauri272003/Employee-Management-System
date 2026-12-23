/**
 * Email sender. Uses SMTP settings from env (SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, MAIL_FROM).
 * Without them, emails are only written to the server log, so the app still works.
 */
const nodemailer = require('nodemailer');

let transporter = null;
const isMailConfigured = () => Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);

const getTransporter = () => {
  if (!transporter) {
    const port = Number(process.env.SMTP_PORT || 587);
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: port === 465,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    });
  }
  return transporter;
};

// Never throws: a failed email must not break the action that triggered it
const sendMail = async ({ to, subject, text }) => {
  if (!to) return false;
  if (!isMailConfigured()) {
    console.log(`📧 (email not configured) To: ${to} | ${subject}`);
    return false;
  }
  try {
    await getTransporter().sendMail({
      from: process.env.MAIL_FROM || process.env.SMTP_USER,
      to,
      subject,
      text,
    });
    return true;
  } catch (error) {
    console.error('Email error:', error.message);
    return false;
  }
};

module.exports = { sendMail, isMailConfigured };
