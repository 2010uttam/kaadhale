'use strict';
/**
 * Mailer.
 *  - If SMTP_URL is configured (e.g. smtp://user:pass@smtp.example.com:587) and the
 *    optional nodemailer dependency is installed, mail is sent for real.
 *  - Otherwise emails are written to data/outbox.log and the verification link is
 *    returned to the API response when EMAIL_MODE=console (default in dev) so the
 *    site is fully testable without an e-mail provider.
 */
const fs = require('fs');
const path = require('path');
const { DATA_DIR } = require('./db');

const MODE = process.env.EMAIL_MODE || (process.env.SMTP_URL ? 'smtp' : 'console');
const OUTBOX = path.join(DATA_DIR, 'outbox.log');

let transporter = null;
if (MODE === 'smtp') {
  try {
    // Optional dependency — only needed in production with a real provider.
    const nodemailer = require('nodemailer');
    transporter = nodemailer.createTransport(process.env.SMTP_URL);
  } catch {
    console.warn('[mailer] SMTP_URL is set but nodemailer is not installed — falling back to log mode.');
  }
}

async function sendMail({ to, subject, text }) {
  const from = process.env.MAIL_FROM || 'KAADHALE <no-reply@kaadhale.in>';
  if (transporter) {
    await transporter.sendMail({ from, to, subject, text });
    return { delivered: true, mode: 'smtp' };
  }
  const entry = `\n===== ${new Date().toISOString()} =====\nFrom: ${from}\nTo: ${to}\nSubject: ${subject}\n\n${text}\n`;
  fs.appendFileSync(OUTBOX, entry);
  if (process.env.NODE_ENV !== 'test') {
    console.log(`\n[mailer:log] To: ${to} | ${subject}\n${text}\n`);
  }
  return { delivered: true, mode: 'log' };
}

module.exports = { sendMail, MODE };
