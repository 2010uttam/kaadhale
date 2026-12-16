'use strict';
/**
 * KAADHALE — server entry point.
 * Serves the static site from /public and the JSON API from /api.
 */
require('dotenv').config();
const path = require('path');
const express = require('express');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const rateLimit = require('express-rate-limit');

const { db } = require('./db');
const S = require('./security');

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

// Behind a reverse proxy (Render/Railway/nginx/codespaces) set TRUST_PROXY=1
if (process.env.TRUST_PROXY === '1') app.set('trust proxy', 1);
app.disable('x-powered-by');

/* ------------------------------ security headers ------------------------------ */
const site = JSON.parse((db.prepare("SELECT value FROM settings WHERE key='site'").get() || {}).value || '{}');
const csp = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'self'",
  "media-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'",
  "upgrade-insecure-requests"
].join('; ');

app.use(helmet({
  contentSecurityPolicy: false,          // set explicitly below (needs 'unsafe-inline' styles only)
  crossOriginEmbedderPolicy: false,
  crossOriginResourcePolicy: { policy: 'same-origin' }
}));
app.use((req, res, next) => {
  res.setHeader('Content-Security-Policy', csp);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  next();
});

const allowedOrigins = (process.env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin) {
    const host = req.headers['x-forwarded-host'] || req.headers.host;
    let sameHost = false;
    try { sameHost = new URL(origin).host === host; } catch {}
    if (sameHost || allowedOrigins.includes(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,DELETE,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-CSRF-Token, X-Analytics-Consent');
    }
  }
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

/* ------------------------------ parsers ------------------------------ */
app.use(cookieParser());
app.use(express.json({ limit: '100kb' }));
app.use(express.urlencoded({ extended: false, limit: '30kb' }));

// Global API rate limit (per IP)
app.use('/api', rateLimit({
  windowMs: 10 * 60e3, max: 600, standardHeaders: true, legacyHeaders: false,
  message: { error: 'Too many requests — please slow down.' }
}));

/* ------------------------------ API routes ------------------------------ */
app.use(S.attachUser);
app.use('/api/auth', require('./routes/auth'));
app.use('/api', require('./routes/public'));
app.use('/api', require('./routes/orders'));
app.use('/api/admin', require('./routes/admin'));

app.get('/api/health', (_req, res) => res.json({ ok: true, time: new Date().toISOString() }));

app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found.' }));

/* ------------------------------ static site ------------------------------ */
const PUBLIC_DIR = path.join(__dirname, '..', 'public');
app.use(express.static(PUBLIC_DIR, {
  extensions: ['html'],
  setHeaders(res, filePath) {
    // Always revalidate (cheap 304s via ETag/Last-Modified) so a deploy is visible
    // on the very next page load — fonts are the only thing cached long-term.
    if (/\.woff2?$/i.test(filePath)) res.setHeader('Cache-Control', 'public, max-age=604800');
    else res.setHeader('Cache-Control', 'no-cache');
  }
}));

// Friendly URLs: dedicated pages + aliases that jump to the right slide
const pages = { '/admin': 'admin.html', '/verify-email': 'verify-email.html' };
for (const [url, file] of Object.entries(pages)) app.get(url, (_req, res) => res.sendFile(path.join(PUBLIC_DIR, file)));
const aliases = { '/terms': 'legal', '/privacy': 'legal', '/refund-policy': 'legal', '/cookies': 'legal', '/menu': 'menu', '/account': 'account', '/reserve': 'reserve', '/cart': 'cart', '/about': 'about', '/reviews': 'reviews', '/contact': 'contact', '/best-sellers': 'best' };
for (const [url, hash] of Object.entries(aliases)) app.get(url, (_req, res) => res.redirect(302, '/#' + hash));

// 404 page for anything else that looks like a page
app.use((req, res) => {
  if (req.method === 'GET' && !req.path.startsWith('/api') && !path.extname(req.path)) {
    return res.status(404).sendFile(path.join(PUBLIC_DIR, '404.html'));
  }
  res.status(404).json({ error: 'Not found.' });
});

/* ------------------------------ error handler ------------------------------ */
app.use((err, req, res, _next) => {
  if (err && err.type === 'entity.too.large') return res.status(413).json({ error: 'Request is too large.' });
  if (err && err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Malformed request.' });
  console.error('[error]', err && err.message ? err.message : err);
  // Never leak stack traces or internal details to clients
  res.status(500).json({ error: 'Something went wrong on our side. Please try again.' });
});

const server = app.listen(PORT, '0.0.0.0', () => {
  console.log(`\n🌿 KAADHALE is running at http://localhost:${PORT}  (env: ${process.env.NODE_ENV || 'development'})`);
  console.log(`   Admin panel:   http://localhost:${PORT}/admin  ·  API health: /api/health\n`);
});

// graceful shutdown
for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => { server.close(() => { try { db.close(); } catch {} process.exit(0); }); });
}

module.exports = app;
