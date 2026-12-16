'use strict';
const express = require('express');
const rateLimit = require('express-rate-limit');
const { db, now } = require('../db');
const S = require('../security');
const { sendMail } = require('../mailer');

const router = express.Router();

const limiter = (max, windowMs = 15 * 60e3, message = 'Too many attempts. Please wait a few minutes and try again.') =>
  rateLimit({ windowMs, max, standardHeaders: true, legacyHeaders: false, message: { error: message } });

const loginLimiter = limiter(10);
const signupLimiter = limiter(8, 60 * 60e3, 'Too many sign-up attempts. Please try again later.');
const emailLimiter = limiter(5, 60 * 60e3, 'Too many email requests. Please try again later.');

const publicUser = (u) => ({ id: u.id, name: u.name, email: u.email, phone: u.phone || '', role: u.role, emailVerified: !!u.email_verified });

/* ------------------------------- signup ------------------------------- */
router.post('/signup', signupLimiter, async (req, res) => {
  const name = S.cleanText(req.body && req.body.name, 80);
  const email = S.cleanEmail(req.body && req.body.email);
  const phone = req.body && req.body.phone ? S.cleanPhone(req.body.phone) : null;
  const password = req.body && req.body.password;
  const consent = !!(req.body && req.body.consent);

  if (name.length < 2) return res.status(400).json({ error: 'Please enter your name.' });
  if (!email) return res.status(400).json({ error: 'Please enter a valid email address.' });
  if (req.body.phone && !phone) return res.status(400).json({ error: 'Please enter a valid 10-digit Indian mobile number, or leave it blank.' });
  const pwErr = S.passwordProblem(password);
  if (pwErr) return res.status(400).json({ error: pwErr });
  if (!consent) return res.status(400).json({ error: 'Please accept the Terms and Privacy Policy to create an account.' });

  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (existing) {
    // Do not reveal whether the account exists in detail; give the generic message.
    return res.status(409).json({ error: 'An account with this email already exists. Try signing in instead.' });
  }

  const hash = S.hashPassword(password);
  const info = db.prepare(`INSERT INTO users (name, email, phone, password_hash, role, email_verified, created_at)
    VALUES (?,?,?,?, 'customer', 0, ?)`).run(name, email, phone, hash, now());
  const userId = Number(info.lastInsertRowid);

  const token = S.issueEmailToken(userId, 'verify_email', 30);
  const base = process.env.PUBLIC_ORIGIN || `${req.protocol}://${req.get('host')}`;
  const link = `${base}/verify-email.html?token=${token}`;
  await sendMail({
    to: email, subject: 'Verify your KAADHALE account',
    text: `Namaste ${name},\n\nPlease confirm your email address to activate your KAADHALE account:\n\n${link}\n\nThis link expires in 30 minutes. If you did not create this account you can ignore this email.\n\n— KAADHALE, Secunderabad`
  });
  S.audit(email, 'signup', { userId });

  const payload = { ok: true, message: 'Account created. Check your inbox for the verification link.' };
  // In log mode there is no real inbox; surface the link so the flow is testable.
  if (process.env.EMAIL_MODE !== 'smtp') payload.devVerifyUrl = link;
  res.status(201).json(payload);
});

/* --------------------------- verify email --------------------------- */
router.post('/verify-email', limiter(20), (req, res) => {
  const token = String((req.body && req.body.token) || '');
  const userId = S.consumeEmailToken(token, 'verify_email');
  if (!userId) return res.status(400).json({ error: 'This verification link is invalid or has expired. Request a new one.' });
  db.prepare('UPDATE users SET email_verified = 1 WHERE id = ?').run(userId);
  S.audit('user:' + userId, 'email_verified');
  res.json({ ok: true });
});

router.post('/resend-verification', emailLimiter, async (req, res) => {
  const email = S.cleanEmail(req.body && req.body.email);
  if (!email) return res.status(400).json({ error: 'Enter the email you signed up with.' });
  const user = db.prepare('SELECT id, name, email, email_verified FROM users WHERE email = ?').get(email);
  // Always answer OK so this endpoint cannot be used to probe for accounts.
  const generic = { ok: true, message: 'If that account exists and is not yet verified, a new link is on its way.' };
  if (!user || user.email_verified) return res.json(generic);
  const token = S.issueEmailToken(user.id, 'verify_email', 30);
  const base = process.env.PUBLIC_ORIGIN || `${req.protocol}://${req.get('host')}`;
  const link = `${base}/verify-email.html?token=${token}`;
  await sendMail({ to: user.email, subject: 'Verify your KAADHALE account', text: `Namaste ${user.name},\n\nConfirm your email to activate your account:\n\n${link}\n\nThis link expires in 30 minutes.` });
  if (process.env.EMAIL_MODE !== 'smtp') return res.json({ ...generic, devVerifyUrl: link });
  res.json(generic);
});

/* ------------------------------- login ------------------------------- */
router.post('/login', loginLimiter, (req, res) => {
  const email = S.cleanEmail(req.body && req.body.email);
  const password = String((req.body && req.body.password) || '');
  if (!email || !password) return res.status(400).json({ error: 'Enter your email and password.' });

  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  const generic = { error: 'Invalid email or password.' };
  if (!user) { S.hashPassword('timing-equaliser-' + password); return res.status(401).json(generic); }

  if (user.locked_until && user.locked_until > now()) {
    return res.status(429).json({ error: 'Too many failed attempts. This account is locked for 15 minutes.' });
  }
  if (!S.verifyPassword(password, user.password_hash)) {
    const fails = user.failed_logins + 1;
    const lock = fails >= 6 ? new Date(Date.now() + 15 * 60e3).toISOString() : null;
    db.prepare('UPDATE users SET failed_logins = ?, locked_until = ? WHERE id = ?').run(lock ? 0 : fails, lock, user.id);
    S.audit(email, 'login_failed', { fails });
    return res.status(401).json(generic);
  }
  db.prepare('UPDATE users SET failed_logins = 0, locked_until = NULL, last_login_at = ? WHERE id = ?').run(now(), user.id);
  S.createSession(res, user.id, req.get('user-agent'));
  S.audit(email, 'login', { role: user.role });
  res.json({ ok: true, user: publicUser(user) });
});

/* ------------------------------- logout ------------------------------- */
router.post('/logout', (req, res) => {
  S.destroySession(req, res);
  res.json({ ok: true });
});

/* -------------------------------- me -------------------------------- */
router.get('/me', (req, res) => {
  if (!req.user) return res.json({ user: null });
  res.json({ user: req.user });
});

/* --------------------------- update profile --------------------------- */
router.patch('/me', S.requireAuth, S.csrfProtect, (req, res) => {
  const name = S.cleanText(req.body && req.body.name, 80);
  const phoneRaw = req.body && req.body.phone;
  const phone = phoneRaw ? S.cleanPhone(phoneRaw) : null;
  if (name.length < 2) return res.status(400).json({ error: 'Please enter your name.' });
  if (phoneRaw && !phone) return res.status(400).json({ error: 'Please enter a valid 10-digit mobile number.' });
  db.prepare('UPDATE users SET name = ?, phone = ? WHERE id = ?').run(name, phone, req.user.id);
  const u = db.prepare('SELECT id, name, email, phone, role, email_verified FROM users WHERE id = ?').get(req.user.id);
  res.json({ ok: true, user: publicUser(u) });
});

/* -------------------------- change password -------------------------- */
router.post('/change-password', S.requireAuth, S.csrfProtect, limiter(6, 15 * 60e3), (req, res) => {
  const current = String((req.body && req.body.current) || '');
  const next = String((req.body && req.body.next) || '');
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  if (!S.verifyPassword(current, user.password_hash)) return res.status(400).json({ error: 'Current password is incorrect.' });
  const err = S.passwordProblem(next);
  if (err) return res.status(400).json({ error: err });
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(S.hashPassword(next), user.id);
  // Log out every other session
  const token = req.cookies[S.SESSION_COOKIE];
  db.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?').run(user.id, S.sha256(token));
  S.audit(user.email, 'password_changed');
  res.json({ ok: true });
});

/* ------------------------------- delete account ------------------------------- */
router.delete('/me', S.requireAuth, S.csrfProtect, (req, res) => {
  if (req.user.role === 'admin') return res.status(400).json({ error: 'Admin accounts cannot be deleted from here.' });
  const password = String((req.body && req.body.password) || '');
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  if (!S.verifyPassword(password, user.password_hash)) return res.status(400).json({ error: 'Password is incorrect.' });
  db.prepare('DELETE FROM users WHERE id = ?').run(user.id);
  S.destroySession(req, res);
  S.audit(user.email, 'account_deleted');
  res.json({ ok: true });
});

module.exports = router;
