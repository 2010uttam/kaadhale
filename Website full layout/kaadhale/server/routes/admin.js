'use strict';
/**
 * Admin API — every route requires an authenticated admin session.
 * The admin can edit text, design (theme + hero image), prices, availability,
 * accept/decline orders, moderate reviews, and see analytics.
 * There is deliberately NO endpoint here that touches code files, the
 * filesystem or environment variables.
 */
const express = require('express');
const rateLimit = require('express-rate-limit');
const { db, now } = require('../db');
const S = require('../security');

const router = express.Router();
router.use(rateLimit({ windowMs: 10 * 60e3, max: 300, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many requests.' } }));
router.use(S.requireAdmin, S.csrfProtect);

const getSite = () => JSON.parse(db.prepare("SELECT value FROM settings WHERE key='site'").get().value);

/* ------------------------------ overview ------------------------------ */
router.get('/stats', (_req, res) => {
  const today = new Date().toISOString().slice(0, 10);
  const o = db.prepare(`SELECT COUNT(*) n, COALESCE(SUM(total),0) rev FROM orders WHERE payment_status='paid' AND status NOT IN ('cancelled','declined')`).get();
  const ot = db.prepare(`SELECT COUNT(*) n, COALESCE(SUM(total),0) rev FROM orders WHERE substr(created_at,1,10)=? AND status NOT IN ('cancelled','declined')`).get(today);
  const r = db.prepare(`SELECT COUNT(*) n, COALESCE(SUM(fee),0) fees FROM reservations WHERE status IN ('confirmed','seated')`).get();
  const pend = db.prepare(`SELECT COUNT(*) n FROM orders WHERE status='placed'`).get().n;
  const revPending = db.prepare(`SELECT COUNT(*) n FROM reviews WHERE status='pending'`).get().n;
  const msgs = db.prepare(`SELECT COUNT(*) n FROM messages WHERE status='new'`).get().n;
  const users = db.prepare(`SELECT COUNT(*) n FROM users WHERE role='customer'`).get().n;
  res.json({
    orders: o.n, revenue: o.rev, ordersToday: ot.n, revenueToday: ot.rev,
    reservations: r.n, reservationFees: r.fees,
    pendingOrders: pend, pendingReviews: revPending, newMessages: msgs, customers: users,
    menuItems: db.prepare('SELECT COUNT(*) n FROM menu_items').get().n,
    unavailableItems: db.prepare('SELECT COUNT(*) n FROM menu_items WHERE available=0').get().n
  });
});

/* ------------------------------ analytics ------------------------------ */
router.get('/analytics', (req, res) => {
  const days = S.clampInt(req.query.days, 7, 90, 14);
  const since = new Date(Date.now() - days * 86400e3).toISOString().slice(0, 10);
  const daily = db.prepare(`SELECT substr(ts,1,10) d, SUM(type='pageview') pv, COUNT(DISTINCT CASE WHEN type='pageview' THEN visitor END) uv,
      COUNT(DISTINCT CASE WHEN type='add_to_cart' THEN visitor END) carts, SUM(type='order_placed') orders, SUM(type='reserve_confirmed') reserves
    FROM analytics_events WHERE substr(ts,1,10) >= ? GROUP BY d ORDER BY d`).all(since);
  const fill = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86400e3).toISOString().slice(0, 10);
    const row = daily.find(x => x.d === d);
    fill.push({ date: d, pv: row ? row.pv : 0, uv: row ? row.uv : 0, carts: row ? row.carts : 0, orders: row ? row.orders : 0, reserves: row ? row.reserves : 0 });
  }
  const topPages = db.prepare(`SELECT COALESCE(page,'(unknown)') page, COUNT(*) n FROM analytics_events WHERE type='pageview' AND substr(ts,1,10) >= ? GROUP BY page ORDER BY n DESC LIMIT 8`).all(since);
  const sections = db.prepare(`SELECT COALESCE(section,'(unknown)') section, COUNT(*) n FROM analytics_events WHERE type='section' AND substr(ts,1,10) >= ? GROUP BY section ORDER BY n DESC LIMIT 10`).all(since);
  const sources = db.prepare(`SELECT COALESCE(utm_source, CASE WHEN referrer IS NOT NULL AND referrer != '' THEN 'referral' ELSE 'direct' END) src, COUNT(DISTINCT visitor) visitors
    FROM analytics_events WHERE type='pageview' AND substr(ts,1,10) >= ? GROUP BY src ORDER BY visitors DESC LIMIT 8`).all(since);
  const campaigns = db.prepare(`SELECT utm_source, utm_medium, utm_campaign, COUNT(DISTINCT visitor) visitors FROM analytics_events
    WHERE type='pageview' AND utm_campaign IS NOT NULL AND substr(ts,1,10) >= ? GROUP BY utm_source, utm_medium, utm_campaign ORDER BY visitors DESC LIMIT 6`).all(since);
  const evTypes = db.prepare(`SELECT type, COUNT(*) n FROM analytics_events WHERE substr(ts,1,10) >= ? GROUP BY type ORDER BY n DESC`).all(since);
  res.json({ days, daily: fill, topPages, sections, sources, campaigns, evTypes });
});

/* ------------------------------ menu ------------------------------ */
router.get('/menu', (_req, res) => {
  const items = db.prepare('SELECT * FROM menu_items ORDER BY sort, id').all().map(i => ({ ...i, tags: JSON.parse(i.tags || '[]'), best_seller: !!i.best_seller, available: !!i.available }));
  const cats = db.prepare('SELECT * FROM categories ORDER BY sort').all();
  res.json({ items, categories: cats });
});

router.patch('/menu/:id', (req, res) => {
  const id = S.clampInt(req.params.id, 1, 1e9, 0);
  const item = db.prepare('SELECT * FROM menu_items WHERE id = ?').get(id);
  if (!item) return res.status(404).json({ error: 'Item not found.' });
  const b = req.body || {};
  const name = b.name !== undefined ? S.cleanText(b.name, 90) : item.name;
  const description = b.description !== undefined ? S.cleanText(b.description, 600) : item.description;
  const price = b.price !== undefined ? S.clampInt(b.price, 1, 10000, item.price) : item.price;
  const category = b.category !== undefined ? String(b.category) : item.category;
  const best = b.bestSeller !== undefined ? (b.bestSeller ? 1 : 0) : item.best_seller;
  const available = b.available !== undefined ? (b.available ? 1 : 0) : item.available;
  if (name.length < 2) return res.status(400).json({ error: 'Name is too short.' });
  if (!db.prepare('SELECT 1 FROM categories WHERE slug=?').get(category)) return res.status(400).json({ error: 'Unknown category.' });
  db.prepare('UPDATE menu_items SET name=?, description=?, price=?, category=?, best_seller=?, available=?, updated_at=? WHERE id=?')
    .run(name, description, price, category, best, available, now(), id);
  S.audit(req.user.email, 'menu_updated', { id, name, price, available });
  res.json({ ok: true });
});

router.post('/menu', (req, res) => {
  const b = req.body || {};
  const name = S.cleanText(b.name, 90);
  const description = S.cleanText(b.description || '', 600);
  const price = S.clampInt(b.price, 1, 10000, 0);
  const category = String(b.category || '');
  if (name.length < 2) return res.status(400).json({ error: 'Enter an item name.' });
  if (!price) return res.status(400).json({ error: 'Enter a valid price.' });
  if (!db.prepare('SELECT 1 FROM categories WHERE slug=?').get(category)) return res.status(400).json({ error: 'Choose a category.' });
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') + '-' + Math.random().toString(36).slice(2, 6);
  const maxSort = db.prepare('SELECT COALESCE(MAX(sort),0) m FROM menu_items').get().m;
  const info = db.prepare(`INSERT INTO menu_items (slug, name, description, price, category, image, best_seller, tags, available, sort, updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(slug, name, description, price, category, null, b.bestSeller ? 1 : 0, '[]', 1, maxSort + 1, now());
  S.audit(req.user.email, 'menu_created', { id: info.lastInsertRowid, name });
  res.status(201).json({ ok: true, id: Number(info.lastInsertRowid) });
});

router.delete('/menu/:id', (req, res) => {
  const id = S.clampInt(req.params.id, 1, 1e9, 0);
  db.prepare('DELETE FROM menu_items WHERE id = ?').run(id);
  S.audit(req.user.email, 'menu_deleted', { id });
  res.json({ ok: true });
});

/* ------------------------------ orders ------------------------------ */
const ORDER_FLOW = ['placed', 'accepted', 'preparing', 'out_for_delivery', 'ready_for_pickup', 'delivered', 'completed'];
const DECLINE_STATUSES = new Set(['cancelled', 'declined']);

router.get('/orders', (req, res) => {
  const status = String(req.query.status || '');
  let rows = db.prepare('SELECT * FROM orders ORDER BY id DESC LIMIT 200').all();
  if (status === 'placed') rows = rows.filter(o => o.status === 'placed');
  else if (status === 'active') rows = rows.filter(o => ['accepted', 'preparing', 'out_for_delivery', 'ready_for_pickup'].includes(o.status));
  else if (status === 'done') rows = rows.filter(o => ['delivered', 'completed'].includes(o.status));
  else if (status === 'declined') rows = rows.filter(o => DECLINE_STATUSES.has(o.status));
  const items = db.prepare('SELECT order_id, name, price, qty, menu_item_id FROM order_items').all();
  const byOrder = {};
  for (const it of items) (byOrder[it.order_id] = byOrder[it.order_id] || []).push(it);
  const users = db.prepare('SELECT id, name, email FROM users').all();
  const uMap = Object.fromEntries(users.map(u => [u.id, u]));
  res.json({
    orders: rows.map(o => ({
      id: o.id, orderNo: o.order_no, type: o.type, status: o.status, subtotal: o.subtotal, tax: o.tax,
      deliveryFee: o.delivery_fee, total: o.total, paymentMethod: o.payment_method, paymentRef: o.payment_ref,
      paymentStatus: o.payment_status, address: o.address, phone: o.phone, notes: o.notes, etaMinutes: o.eta_minutes,
      statusHistory: JSON.parse(o.status_history || '[]'), createdAt: o.created_at, updatedAt: o.updated_at,
      items: byOrder[o.id] || [], user: uMap[o.user_id] || null
    }))
  });
});

router.post('/orders/:id/status', (req, res) => {
  const id = S.clampInt(req.params.id, 1, 1e9, 0);
  const status = String((req.body && req.body.status) || '');
  const o = db.prepare('SELECT * FROM orders WHERE id = ?').get(id);
  if (!o) return res.status(404).json({ error: 'Order not found.' });
  if (!ORDER_FLOW.includes(status) && status !== 'cancelled' && status !== 'declined') return res.status(400).json({ error: 'Unknown status.' });
  if (['delivered', 'completed', 'cancelled', 'declined'].includes(o.status)) return res.status(400).json({ error: `Order is already ${o.status}.` });
  const hist = JSON.parse(o.status_history || '[]');
  hist.push({ s: status, t: now(), by: 'admin' });
  const payStatus = (status === 'cancelled' || status === 'declined') ? 'refunded' : o.payment_status;
  db.prepare('UPDATE orders SET status=?, status_history=?, payment_status=?, updated_at=? WHERE id=?').run(status, JSON.stringify(hist), payStatus, now(), id);
  S.audit(req.user.email, 'order_status', { orderNo: o.order_no, to: status });
  res.json({ ok: true, status });
});

/* ------------------------------ reviews ------------------------------ */
router.get('/reviews', (_req, res) => {
  res.json({ reviews: db.prepare("SELECT r.*, u.email FROM reviews r LEFT JOIN users u ON u.id=r.user_id ORDER BY CASE status WHEN 'pending' THEN 0 ELSE 1 END, r.created_at DESC").all() });
});
router.post('/reviews/:id/status', (req, res) => {
  const id = S.clampInt(req.params.id, 1, 1e9, 0);
  const status = String((req.body && req.body.status) || '');
  if (!['approved', 'pending', 'hidden'].includes(status)) return res.status(400).json({ error: 'Invalid status.' });
  const info = db.prepare('UPDATE reviews SET status=?, updated_at=? WHERE id=?').run(status, now(), id);
  if (!info.changes) return res.status(404).json({ error: 'Review not found.' });
  S.audit(req.user.email, 'review_status', { id, status });
  res.json({ ok: true });
});
router.post('/reviews/:id/reply', (req, res) => {
  const id = S.clampInt(req.params.id, 1, 1e9, 0);
  const reply = S.cleanText(req.body && req.body.reply, 500);
  const info = db.prepare('UPDATE reviews SET admin_reply=?, updated_at=? WHERE id=?').run(reply || null, now(), id);
  if (!info.changes) return res.status(404).json({ error: 'Review not found.' });
  S.audit(req.user.email, 'review_reply', { id });
  res.json({ ok: true });
});

/* ------------------------------ reservations ------------------------------ */
router.get('/reservations', (req, res) => {
  const date = String(req.query.date || '');
  let rows;
  if (/^\d{4}-\d{2}-\d{2}$/.test(date)) rows = db.prepare("SELECT r.*, u.name uname, u.email uemail FROM reservations r LEFT JOIN users u ON u.id=r.user_id WHERE r.date=? ORDER BY r.slot, r.table_no").all(date);
  else rows = db.prepare("SELECT r.*, u.name uname, u.email uemail FROM reservations r LEFT JOIN users u ON u.id=r.user_id ORDER BY r.date DESC, r.slot DESC LIMIT 300").all();
  res.json({ reservations: rows.map(r => ({ id: r.id, resNo: r.res_no, date: r.date, slot: r.slot, partySize: r.party_size, tableNo: r.table_no, fee: r.fee, status: r.status, paymentRef: r.payment_ref, user: { name: r.uname, email: r.uemail }, createdAt: r.created_at })) });
});
router.post('/reservations/:id/status', (req, res) => {
  const id = S.clampInt(req.params.id, 1, 1e9, 0);
  const status = String((req.body && req.body.status) || '');
  if (!['confirmed', 'seated', 'completed', 'cancelled', 'no_show'].includes(status)) return res.status(400).json({ error: 'Invalid status.' });
  const info = db.prepare('UPDATE reservations SET status=? WHERE id=?').run(status, id);
  if (!info.changes) return res.status(404).json({ error: 'Reservation not found.' });
  S.audit(req.user.email, 'reservation_status', { id, status });
  res.json({ ok: true });
});

/* ------------------------------ messages ------------------------------ */
router.get('/messages', (_req, res) => {
  res.json({ messages: db.prepare('SELECT * FROM messages ORDER BY created_at DESC LIMIT 200').all() });
});
router.post('/messages/:id/status', (req, res) => {
  const id = S.clampInt(req.params.id, 1, 1e9, 0);
  const status = String((req.body && req.body.status) || '');
  if (!['new', 'read', 'replied', 'archived'].includes(status)) return res.status(400).json({ error: 'Invalid status.' });
  db.prepare('UPDATE messages SET status=? WHERE id=?').run(status, id);
  res.json({ ok: true });
});

/* ------------------------------ customers ------------------------------ */
router.get('/customers', (_req, res) => {
  const rows = db.prepare(`SELECT u.id, u.name, u.email, u.phone, u.email_verified, u.created_at, u.last_login_at,
      (SELECT COUNT(*) FROM orders o WHERE o.user_id=u.id) orders,
      (SELECT COALESCE(SUM(total),0) FROM orders o WHERE o.user_id=u.id AND o.status NOT IN ('cancelled','declined')) spent
    FROM users u WHERE u.role='customer' ORDER BY u.created_at DESC LIMIT 300`).all();
  res.json({ customers: rows });
});

/* ------------------------------ content (text + design) ------------------------------ */
router.get('/content', (_req, res) => {
  let row = db.prepare("SELECT value FROM settings WHERE key='site'").get();
  res.json({ site: JSON.parse(row.value) });
});

const ALLOWED_KEYS = [
  'brand.name','brand.tagline','brand.telugu','brand.vegNote','announcement.text','announcement.active',
  'hero.kicker','hero.headline','hero.sub','about.heading','about.body1','about.body2','about.body3',
  'contact.phone','contact.phoneRaw','contact.email','contact.addressLine1','contact.addressLine2','contact.plusCode','contact.mapsUrl',
  'google.rating','google.count','google.priceRange','google.summary','google.note','theme','adminNote'
];

router.patch('/content', (req, res) => {
  const body = req.body || {};
  const site = getSite();
  const touched = [];
  // Flat key/value patch (safe subset only)
  for (const [key, val] of Object.entries(body.patch || {})) {
    if (!ALLOWED_KEYS.includes(key)) continue;
    const parts = key.split('.');
    let target = site;
    for (let i = 0; i < parts.length - 1; i++) target = target[parts[i]];
    target[parts[parts.length - 1]] = typeof val === 'boolean' ? val : S.cleanText(String(val), key === 'about.body1' || key === 'about.body2' || key === 'about.body3' || key.startsWith('google.') ? 2500 : 300);
    touched.push(key);
  }
  // Policies (multi-line documents)
  if (body.policies && typeof body.policies === 'object') {
    for (const p of ['terms', 'privacy', 'refund', 'cookies']) {
      if (typeof body.policies[p] === 'string') {
        site.policies[p] = S.cleanText(body.policies[p], 30000);
        touched.push('policies.' + p);
      }
    }
  }
  // Last-updated date shown on the policy pages (YYYY-MM-DD)
  if (typeof body.updated === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.updated)) {
    site.policies.updated = body.updated;
    touched.push('policies.updated');
  }
  // FAQs (array of {q,a})
  if (Array.isArray(body.faqs)) {
    site.faqs = body.faqs.slice(0, 30).map(f => ({ q: S.cleanText(f && f.q, 160), a: S.cleanText(f && f.a, 900) })).filter(f => f.q && f.a);
    touched.push('faqs');
  }
  // Opening hours
  if (Array.isArray(body.hours)) {
    site.contact.hours = body.hours.slice(0, 8).map(h => ({ days: S.cleanText(h && h.days, 60), time: S.cleanText(h && h.time, 60) })).filter(h => h.days && h.time);
    touched.push('contact.hours');
  }
  db.prepare("UPDATE settings SET value=?, updated_at=? WHERE key='site'").run(JSON.stringify(site), now());
  S.audit(req.user.email, 'content_updated', { touched });
  res.json({ ok: true, site, touched });
});

/* ------------------------------ audit log ------------------------------ */
router.get('/audit', (_req, res) => {
  res.json({ log: db.prepare('SELECT * FROM audit_log ORDER BY id DESC LIMIT 100').all() });
});

module.exports = router;
