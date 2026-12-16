'use strict';
/**
 * Public API: site content, menu, reviews, contact, analytics events.
 */
const express = require('express');
const rateLimit = require('express-rate-limit');
const { db, now } = require('../db');
const S = require('../security');

const router = express.Router();

const postLimiter = rateLimit({
  windowMs: 10 * 60e3, max: 20, standardHeaders: true, legacyHeaders: false,
  message: { error: 'Too many requests. Please wait a few minutes.' }
});
// analytics beacons fire on every slide change, so they get a roomier bucket of their own
const eventLimiter = rateLimit({
  windowMs: 10 * 60e3, max: 180, standardHeaders: true, legacyHeaders: false,
  message: { error: 'Too many events.' }
});

const getSettings = () => {
  const row = db.prepare("SELECT value FROM settings WHERE key = 'site'").get();
  if (!row) return null;
  return JSON.parse(row.value);
};

/* ------------------------------ content ------------------------------ */
router.get('/content', (_req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ site: getSettings(), updated: now() });
});

/* ------------------------------- menu ------------------------------- */
router.get('/menu', (req, res) => {
  const q = S.cleanText(req.query.q || '', 60).toLowerCase();
  const cat = S.cleanText(req.query.category || '', 40).toLowerCase();
  const best = req.query.best === '1';
  const includeUnavailable = req.query.all === '1';
  let items = db.prepare('SELECT * FROM menu_items ORDER BY sort, id').all();
  if (!includeUnavailable) items = items.filter(i => i.available);
  if (cat) items = items.filter(i => i.category === cat);
  if (best) items = items.filter(i => i.best_seller);
  if (q) items = items.filter(i => (i.name + ' ' + i.description).toLowerCase().includes(q));
  const cats = db.prepare('SELECT * FROM categories ORDER BY sort').all();
  const counts = {};
  for (const i of db.prepare('SELECT category, COUNT(*) n, SUM(available) a FROM menu_items GROUP BY category').all()) {
    counts[i.category] = i.a;
  }
  res.set('Cache-Control', 'no-store');
  res.json({
    categories: cats.map(c => ({ ...c, count: counts[c.slug] || 0 })),
    items: items.map(i => ({ ...i, tags: JSON.parse(i.tags || '[]'), best_seller: !!i.best_seller, available: !!i.available })),
    total: items.length
  });
});

/* ------------------------------ reviews ------------------------------ */
router.get('/reviews', (_req, res) => {
  const rows = db.prepare("SELECT id, author_name, rating, title, body, admin_reply, created_at, source FROM reviews WHERE status = 'approved' ORDER BY created_at DESC LIMIT 100").all();
  const agg = db.prepare("SELECT COUNT(*) n, AVG(rating) avg, SUM(rating = 5) f5, SUM(rating = 4) f4, SUM(rating = 3) f3, SUM(rating = 2) f2, SUM(rating = 1) f1 FROM reviews WHERE status = 'approved'").get();
  res.set('Cache-Control', 'no-store');
  res.json({ reviews: rows, summary: { count: agg.n || 0, average: agg.avg ? Number(agg.avg).toFixed(1) : null, dist: [agg.f5 || 0, agg.f4 || 0, agg.f3 || 0, agg.f2 || 0, agg.f1 || 0] } });
});

router.post('/reviews', postLimiter, (req, res) => {
  const rating = S.clampInt(req.body && req.body.rating, 1, 5, 0);
  const title = S.cleanText(req.body && req.body.title, 90);
  const body = S.cleanText(req.body && req.body.body, 1200);
  const consent = !!(req.body && req.body.consent);
  if (!rating) return res.status(400).json({ error: 'Please choose a star rating.' });
  if (body.length < 10) return res.status(400).json({ error: 'Please write at least 10 characters in your review.' });
  if (!consent) return res.status(400).json({ error: 'Please confirm you actually dined with us and that this review is your own.' });
  let userId = null, name = S.cleanText(req.body && req.body.name, 60);
  if (req.user) { userId = req.user.id; name = req.user.name; }
  if (!name || name.length < 2) return res.status(400).json({ error: 'Please tell us your name.' });

  const info = db.prepare(`INSERT INTO reviews (user_id, author_name, rating, title, body, status, source, created_at)
    VALUES (?,?,?,?,?, 'pending', 'website', ?)`).run(userId, name, rating, title || null, body, now());
  S.audit(name, 'review_submitted', { id: info.lastInsertRowid, rating });
  res.status(201).json({ ok: true, id: Number(info.lastInsertRowid), message: 'Thank you! Your review will appear once our team has checked it.' });
});

/* ------------------------------ messages ------------------------------ */
router.post('/contact', postLimiter, async (req, res) => {
  const name = S.cleanText(req.body && req.body.name, 80);
  const email = S.cleanEmail(req.body && req.body.email);
  const phoneRaw = req.body && req.body.phone;
  const phone = phoneRaw ? S.cleanPhone(phoneRaw) : null;
  const subject = S.cleanText(req.body && req.body.subject, 120);
  const body = S.cleanText(req.body && req.body.body, 2000);
  const consent = !!(req.body && req.body.consent);
  if (name.length < 2) return res.status(400).json({ error: 'Please enter your name.' });
  if (!email) return res.status(400).json({ error: 'Please enter a valid email address.' });
  if (phoneRaw && !phone) return res.status(400).json({ error: 'Please enter a valid mobile number or leave it blank.' });
  if (subject.length < 2) return res.status(400).json({ error: 'Please choose a subject.' });
  if (body.length < 10) return res.status(400).json({ error: 'Please write a little more in your message.' });
  if (!consent) return res.status(400).json({ error: 'Please tick the consent box so we can reply to you.' });
  db.prepare('INSERT INTO messages (name, email, phone, subject, body, consent, status, created_at) VALUES (?,?,?,?,?,1,?,?)')
    .run(name, email, phone, subject, body, 'new', now());
  S.audit(email, 'contact_message');
  res.status(201).json({ ok: true, message: 'Thank you — we have your message and will reply within one working day.' });
});

/* ------------------------------ analytics ------------------------------ */
// Lightweight, consent-gated, first-party analytics. No IP addresses stored.
const VALID_EVENTS = new Set(['pageview', 'section', 'add_to_cart', 'begin_checkout', 'order_placed', 'reserve_start', 'reserve_confirmed', 'signup', 'login', 'search']);
const UTM = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'];

router.post('/events', eventLimiter, (req, res) => {
  if (req.headers['x-analytics-consent'] !== '1') return res.status(200).json({ ok: true, skipped: true });
  const type = String((req.body && req.body.type) || '');
  if (!VALID_EVENTS.has(type)) return res.status(400).json({ error: 'Unknown event.' });
  const page = S.cleanText(req.body.page || '', 80);
  const section = S.cleanText(req.body.section || '', 40);
  const visitor = S.cleanText(req.body.visitor || '', 40);
  const utm = {};
  for (const k of UTM) utm[k] = S.cleanText((req.body[k] || ''), 60) || null;
  const referrer = S.cleanText(req.body.referrer || '', 140);
  const meta = req.body.meta && typeof req.body.meta === 'object' ? JSON.stringify(req.body.meta).slice(0, 400) : null;
  db.prepare(`INSERT INTO analytics_events (ts, type, page, section, visitor, utm_source, utm_medium, utm_campaign, utm_content, utm_term, referrer, meta)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`).run(now(), type, page || null, section || null, visitor || null, utm.utm_source, utm.utm_medium, utm.utm_campaign, utm.utm_content, utm.utm_term, referrer || null, meta);
  res.json({ ok: true });
});

module.exports = router;
