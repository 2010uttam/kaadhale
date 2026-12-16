'use strict';
/**
 * Security helpers: password hashing, sessions, CSRF, sanitising, rate limits.
 */
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const sanitizeHtml = require('sanitize-html');
const validator = require('validator');
const { db, now } = require('./db');

const SESSION_COOKIE = 'kdl_sid';
const CSRF_COOKIE = 'kdl_csrf';
const SESSION_DAYS = 7;
const BCRYPT_ROUNDS = 12;

const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const randToken = (bytes = 32) => crypto.randomBytes(bytes).toString('base64url');

/* ----------------------------- passwords ----------------------------- */
const hashPassword = (pw) => bcrypt.hashSync(pw, BCRYPT_ROUNDS);
const verifyPassword = (pw, hash) => bcrypt.compareSync(String(pw), String(hash));

function passwordProblem(pw) {
  if (typeof pw !== 'string' || pw.length < 8) return 'Password must be at least 8 characters.';
  if (pw.length > 128) return 'Password is too long.';
  if (!/[a-zA-Z]/.test(pw) || !/\d/.test(pw)) return 'Password must include at least one letter and one number.';
  return null;
}

/* ----------------------------- sanitising ----------------------------- */
const STRIP_ALL = { allowedTags: [], allowedAttributes: {} };
/** sanitize-html escapes &, < and > in text nodes; turn them back into plain
 *  characters so values like "dosas & coffee" survive a save → load round-trip.
 *  The result is still plain text (tags are already gone) and every renderer
 *  re-escapes with textContent / an HTML escaper before it reaches the DOM. */
const decodeEntities = (s) => s
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
  .replace(/&amp;/g, '&');
/** Strip every tag and collapse whitespace. Output is always plain text. */
const cleanText = (v, max = 500) => {
  if (v === null || v === undefined) return '';
  let s = decodeEntities(sanitizeHtml(String(v), STRIP_ALL));
  s = s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
  s = s.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  return s.slice(0, max);
};
const cleanEmail = (v) => {
  const e = String(v || '').trim().toLowerCase();
  return validator.isEmail(e) && e.length <= 254 ? e : null;
};
const cleanPhone = (v) => {
  const s = String(v || '').replace(/[^\d+]/g, '');
  const digits = s.replace(/\D/g, '');
  if (digits.length === 10 && /^[6-9]/.test(digits)) return digits;
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2);
  return null;
};
const escapeLike = (s) => s.replace(/[\\%_]/g, (m) => '\\' + m);

/* ----------------------------- validation ----------------------------- */
const clampInt = (v, min, max, dflt = min) => {
  const n = Number(v);
  if (!Number.isFinite(n)) return dflt;
  return Math.min(max, Math.max(min, Math.round(n)));
};

/* ----------------------------- sessions ----------------------------- */
function createSession(res, userId, userAgent) {
  const token = randToken(32);
  const expires = new Date(Date.now() + SESSION_DAYS * 86400e3);
  db.prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at, user_agent) VALUES (?,?,?,?,?)')
    .run(sha256(token), userId, now(), expires.toISOString(), String(userAgent || '').slice(0, 250));
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true, sameSite: 'lax', secure: process.env.COOKIE_SECURE === '1',
    maxAge: SESSION_DAYS * 86400e3, path: '/'
  });
  // CSRF token readable by our own JS only (double-submit pattern)
  res.cookie(CSRF_COOKIE, randToken(24), {
    httpOnly: false, sameSite: 'lax', secure: process.env.COOKIE_SECURE === '1',
    maxAge: SESSION_DAYS * 86400e3, path: '/'
  });
  return token;
}

function destroySession(req, res) {
  const token = req.cookies && req.cookies[SESSION_COOKIE];
  if (token) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha256(token));
  res.clearCookie(SESSION_COOKIE, { path: '/' });
  res.clearCookie(CSRF_COOKIE, { path: '/' });
}

/** Attaches req.user (or null) from the session cookie. */
function attachUser(req, _res, next) {
  req.user = null;
  const token = req.cookies && req.cookies[SESSION_COOKIE];
  if (token) {
    const row = db.prepare(`SELECT s.token_hash, s.expires_at, u.id, u.name, u.email, u.phone, u.role, u.email_verified
      FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?`).get(sha256(token));
    if (row) {
      if (row.expires_at < now()) {
        db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(row.token_hash);
      } else {
        req.user = { id: row.id, name: row.name, email: row.email, phone: row.phone, role: row.role, emailVerified: !!row.email_verified };
      }
    }
  }
  next();
}

/* ----------------------------- guards ----------------------------- */
function requireAuth(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Please sign in to continue.' });
  next();
}
function requireVerified(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Please sign in to continue.' });
  if (!req.user.emailVerified) return res.status(403).json({ error: 'Please verify your email first.', code: 'EMAIL_UNVERIFIED' });
  next();
}
function requireAdmin(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Please sign in to continue.' });
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'Admin access only.' });
  next();
}

/**
 * CSRF: double-submit cookie check + Origin check on state-changing requests.
 * Safe methods pass through.
 */
const SAFE = new Set(['GET', 'HEAD', 'OPTIONS']);
function csrfProtect(req, res, next) {
  if (SAFE.has(req.method)) return next();
  const origin = req.headers.origin;
  if (origin) {
    const host = req.headers['x-forwarded-host'] || req.headers.host;
    let ok = false;
    try { ok = new URL(origin).host === host; } catch { ok = false; }
    if (process.env.PUBLIC_ORIGIN && origin === process.env.PUBLIC_ORIGIN) ok = true;
    if (!ok) return res.status(403).json({ error: 'Cross-origin request blocked.' });
  }
  const cookieToken = (req.cookies && req.cookies[CSRF_COOKIE]) || '';
  const headerToken = req.get('x-csrf-token') || '';
  if (!cookieToken || !headerToken || cookieToken.length < 16) {
    return res.status(403).json({ error: 'Missing security token. Refresh the page and try again.', code: 'CSRF' });
  }
  const a = Buffer.from(cookieToken), b = Buffer.from(headerToken);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return res.status(403).json({ error: 'Security token mismatch. Refresh the page and try again.', code: 'CSRF' });
  }
  next();
}

/* ----------------------------- email tokens ----------------------------- */
function issueEmailToken(userId, purpose, ttlMinutes = 30) {
  const token = randToken(24);
  db.prepare('INSERT INTO email_tokens (token_hash, user_id, purpose, created_at, expires_at) VALUES (?,?,?,?,?)')
    .run(sha256(token), userId, purpose, now(), new Date(Date.now() + ttlMinutes * 60e3).toISOString());
  return token;
}
function consumeEmailToken(token, purpose) {
  if (!token || typeof token !== 'string') return null;
  const row = db.prepare('SELECT * FROM email_tokens WHERE token_hash = ? AND purpose = ?').get(sha256(token), purpose);
  if (!row || row.used_at || row.expires_at < now()) return null;
  db.prepare('UPDATE email_tokens SET used_at = ? WHERE token_hash = ?').run(now(), row.token_hash);
  return row.user_id;
}

function audit(actor, action, detail) {
  try {
    db.prepare('INSERT INTO audit_log (ts, actor, action, detail) VALUES (?,?,?,?)')
      .run(now(), actor || 'system', action, typeof detail === 'string' ? detail : JSON.stringify(detail || {}));
  } catch { /* never fail a request because of logging */ }
}

module.exports = {
  SESSION_COOKIE, CSRF_COOKIE, sha256, randToken, hashPassword, verifyPassword, passwordProblem,
  cleanText, cleanEmail, cleanPhone, escapeLike, clampInt,
  createSession, destroySession, attachUser, requireAuth, requireVerified, requireAdmin, csrfProtect,
  issueEmailToken, consumeEmailToken, audit
};
