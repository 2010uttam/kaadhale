'use strict';
/**
 * Seed script — idempotent. Run with: npm run seed
 *   - menu categories + 150 items (from server/menu.json)
 *   - default site content (from server/defaults.js)
 *   - 40 physical tables (26 reservable = 65%)
 *   - admin account from ADMIN_EMAIL / ADMIN_PASSWORD env vars
 *   - sample reviews (explicitly marked as sample in admin panel)
 * If DEMO_DATA=1 also seeds a demo customer, orders and analytics events.
 */
require('dotenv').config();
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const { db, now } = require('./db');
const defaults = require('./defaults');
const menu = require('./menu.json');

const seedSettings = () => {
  const upsert = db.prepare('INSERT OR IGNORE INTO settings (key, value, updated_at) VALUES (?,?,?)');
  upsert.run('site', JSON.stringify(defaults), now());
  console.log('• settings: default content ready');
};

const seedMenu = () => {
  const insCat = db.prepare(`INSERT INTO categories (slug, name, tagline, glyph, cover, sort)
    VALUES (@slug, @name, @tagline, @glyph, @cover, @sort)
    ON CONFLICT(slug) DO UPDATE SET name=excluded.name, tagline=excluded.tagline, sort=excluded.sort`);
  menu.categories.forEach((c, i) => insCat.run({ ...c, sort: i }));

  const count = db.prepare('SELECT COUNT(*) AS n FROM menu_items').get().n;
  if (count > 0) { console.log(`• menu: ${count} items already present — skipping item import`); return; }

  const insItem = db.prepare(`INSERT INTO menu_items (slug, name, description, price, category, image, best_seller, tags, available, sort, updated_at)
    VALUES (@slug, @name, @desc, @price, @cat, @img, @best, @tags, @available, @sort, @ts)`);
  const tx = db.transaction((items) => {
    for (const it of items) insItem.run({ ...it, tags: JSON.stringify(it.tags || []), ts: now() });
  });
  tx(menu.items);
  console.log(`• menu: ${menu.items.length} items across ${menu.categories.length} categories imported`);
};

const seedTables = () => {
  const n = db.prepare('SELECT COUNT(*) AS n FROM restaurant_tables').get().n;
  if (n > 0) { console.log(`• tables: ${n} already present`); return; }
  // 40 tables. Exactly 26 reservable = 65% (the rest are walk-in only).
  // Zones mirror the two halls in the reference photos.
  const tables = [];
  const add = (no, seats, zone, reservable) => tables.push({ table_no: no, seats, zone, reservable });
  // Window Hall (left photo): T1–T14 → 9 reservable
  add('T1', 2, 'Window Hall', 1); add('T2', 2, 'Window Hall', 1); add('T3', 2, 'Window Hall', 1); add('T4', 2, 'Window Hall', 0);
  add('T5', 4, 'Window Hall', 1); add('T6', 4, 'Window Hall', 1); add('T7', 4, 'Window Hall', 1); add('T8', 4, 'Window Hall', 0);
  add('T9', 6, 'Window Hall', 1); add('T10', 6, 'Window Hall', 1);
  add('T11', 4, 'Window Hall', 0); add('T12', 4, 'Window Hall', 0);
  add('T13', 2, 'Window Hall', 1); add('T14', 2, 'Window Hall', 0);
  // Central Hall (right photo): T15–T32 → 11 reservable
  add('T15', 2, 'Central Hall', 1); add('T16', 2, 'Central Hall', 1); add('T17', 2, 'Central Hall', 1); add('T18', 2, 'Central Hall', 0);
  add('T19', 4, 'Central Hall', 1); add('T20', 4, 'Central Hall', 1); add('T21', 4, 'Central Hall', 1); add('T22', 4, 'Central Hall', 1);
  add('T23', 4, 'Central Hall', 0); add('T24', 4, 'Central Hall', 0);
  add('T25', 4, 'Central Hall', 1); add('T26', 4, 'Central Hall', 1); add('T27', 4, 'Central Hall', 1); add('T28', 4, 'Central Hall', 0);
  add('T29', 6, 'Central Hall', 1); add('T30', 6, 'Central Hall', 0);
  add('T31', 2, 'Central Hall', 0); add('T32', 2, 'Central Hall', 0);
  // Private dining room: T33–T36 → 4 reservable
  add('T33', 8, 'Private Room', 1); add('T34', 8, 'Private Room', 1); add('T35', 8, 'Private Room', 1);
  add('T36', 10, 'Private Room', 1);
  // Terrace / entrance: T37–T40 → 2 reservable
  add('T37', 4, 'Terrace', 1); add('T38', 4, 'Terrace', 1);
  add('T39', 2, 'Terrace', 0); add('T40', 2, 'Terrace', 0);
  const ins = db.prepare('INSERT INTO restaurant_tables (table_no, seats, reservable, zone) VALUES (@table_no, @seats, @reservable, @zone)');
  db.transaction(() => tables.forEach(t => ins.run(t)))();
  const res = tables.filter(t => t.reservable).length;
  console.log(`• tables: ${tables.length} added, ${res} reservable (${Math.round(res/tables.length*100)}%)`);
};

const seedAdmin = () => {
  const email = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  if (!email) { console.log('• admin: ADMIN_EMAIL not set — skipping admin account (set it in .env and re-run)'); return; }
  const existing = db.prepare('SELECT id, role FROM users WHERE email = ?').get(email);
  if (existing) {
    if (existing.role !== 'admin') db.prepare("UPDATE users SET role='admin' WHERE id = ?").run(existing.id);
    console.log('• admin: account already exists for', email);
    return;
  }
  const pass = process.env.ADMIN_PASSWORD || crypto.randomBytes(9).toString('base64url');
  const hash = bcrypt.hashSync(pass, 12);
  db.prepare(`INSERT INTO users (name, email, phone, password_hash, role, email_verified, created_at)
              VALUES (?,?,?,?,?,1,?)`).run('Kaadhale Admin', email, null, hash, 'admin', now());
  console.log('• admin: created for', email);
  if (!process.env.ADMIN_PASSWORD) console.log('  ── generated password:', pass, '(change it after first login)');
};

const seedReviews = () => {
  const n = db.prepare('SELECT COUNT(*) AS n FROM reviews').get().n;
  if (n > 0) { console.log(`• reviews: ${n} already present`); return; }
  const rows = [
    ['Aravind K.', 5, 'Best ghee podi dosa in Secunderabad', 'Ordered breakfast here twice this week. The ghee podi masala dosa is crisp all the way to the centre and the sambar is properly tangy. Filter coffee is served hot in a proper davara-tumbler.', 'approved'],
    ['Sneha R.', 5, 'Cozy and genuinely welcoming', 'Loved the ambience — warm lamps, soft music, clean tables. Staff refilled our chutneys without being asked. Great for family breakfasts.', 'approved'],
    ['Mohan V.', 4, 'Superb thali, go early', 'The lunch thali is generous and everything tastes home-made. Gets busy after 1 PM — reach by 12:30.', 'approved'],
    ['Divya P.', 5, 'Millet dosas are a winner', 'So glad they have millet options. The multi millet ghee karam dosa is spicy in the best way. Will be back.', 'approved'],
    ['Rahul S.', 4, 'Great chai, decent snacks', 'Jaggery chai and mirchi bajji in the evening is a lovely combo. Punugulu were hot and crisp.', 'approved'],
    ['Kavya M.', 5, 'Filter coffee tiramisu!', 'Did not expect a dessert this good at a tiffin place. The filter coffee tiramisu is a must-order.', 'approved']
  ];
  const ins = db.prepare(`INSERT INTO reviews (user_id, author_name, rating, title, body, status, source, created_at)
    VALUES (NULL, ?, ?, ?, ?, ?, 'sample', ?)`);
  const base = Date.now() - rows.length * 36e5 * 26;
  db.transaction(() => rows.forEach((r, i) => ins.run(r[0], r[1], r[2], r[3], r[4], new Date(base + i * 36e5 * 24).toISOString())))();
  console.log(`• reviews: ${rows.length} sample reviews added (marked as samples in admin)`);
};

const seedDemo = () => {
  if (process.env.DEMO_DATA !== '1') return;
  const email = 'demo@kaadhale.in';
  let user = db.prepare('SELECT id FROM users WHERE email=?').get(email);
  if (!user) {
    const hash = bcrypt.hashSync('DemoUser@2026', 12);
    user = { id: db.prepare(`INSERT INTO users (name, email, phone, password_hash, role, email_verified, created_at)
      VALUES ('Demo Customer', ?, '9876543210', ?, 'customer', 1, ?)`).run(email, hash, now()).lastInsertRowid };
    console.log('• demo: customer demo@kaadhale.in / DemoUser@2026 created');
  }
  const items = db.prepare("SELECT id, name, price FROM menu_items WHERE available=1 ORDER BY sort LIMIT 60").all();
  const pick = (i) => items[(i * 7 + 3) % items.length];
  const orders = [
    ['KDO-DEMO-1001', 'delivery', 'delivered', [0, 1, 2], 3],
    ['KDO-DEMO-1002', 'takeaway', 'completed', [4, 5], 8],
    ['KDO-DEMO-1003', 'dine-in', 'accepted', [7, 8, 9], 12],
    ['KDO-DEMO-1004', 'delivery', 'placed', [3, 6], 32]
  ];
  const seen = db.prepare('SELECT COUNT(*) n FROM orders WHERE order_no LIKE ?').get('KDO-DEMO-%').n;
  if (seen === 0) {
    for (const [no, type, status, idxs, agoH] of orders) {
      const lines = idxs.map(i => ({ ...pick(i), qty: 1 + (i % 2) }));
      const subtotal = lines.reduce((s, l) => s + l.price * l.qty, 0);
      const tax = Math.round(subtotal * 0.05);
      const fee = type === 'delivery' ? 40 : 0;
      const ts = new Date(Date.now() - agoH * 36e5).toISOString();
      const oid = db.prepare(`INSERT INTO orders (order_no, user_id, type, status, subtotal, tax, delivery_fee, total, payment_method, payment_ref, payment_status, payment_last4, address, phone, eta_minutes, status_history, created_at, updated_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(no, user.id, type, status, subtotal, tax, fee, subtotal + tax + fee, 'upi', 'DEMO-' + no.slice(-4), 'paid', null, type === 'delivery' ? 'Demo address, Secunderabad' : null, '9876543210', 35, JSON.stringify([{ s: 'placed', t: ts }]), ts, ts).lastInsertRowid;
      for (const l of lines) db.prepare('INSERT INTO order_items (order_id, menu_item_id, name, price, qty) VALUES (?,?,?,?,?)').run(oid, l.id, l.name, l.price, l.qty);
    }
    console.log('• demo: 4 sample orders created');
  }
  const an = db.prepare('SELECT COUNT(*) n FROM analytics_events').get().n;
  if (an === 0) {
    const ins = db.prepare('INSERT INTO analytics_events (ts, type, page, section, visitor, utm_source, utm_medium, utm_campaign, referrer, meta) VALUES (?,?,?,?,?,?,?,?,?,?)');
    const pages = ['/', '/#menu', '/#best-sellers', '/#reviews', '/#about', '/#reserve'];
    const sections = ['hero', 'menu', 'best-sellers', 'reserve', 'reviews', 'about', 'contact'];
    const tx = db.transaction(() => {
      for (let d = 0; d < 14; d++) {
        const day = new Date(Date.now() - d * 86400e3);
        const visits = 40 + Math.round(30 * Math.abs(Math.sin(d * 1.7)));
        for (let v = 0; v < visits; v++) {
          const visitor = 'v' + Math.floor(Math.random() * 900 + 100) + d;
          const ts = new Date(day.getTime() - Math.random() * 86400e3).toISOString();
          const utm = v % 6 === 0 ? ['instagram', 'social', 'winter-dosa-trail'] : v % 9 === 0 ? ['google', 'cpc', 'brand-search'] : [null, null, null];
          ins.run(ts, 'pageview', pages[v % pages.length], null, visitor, utm[0], utm[1], utm[2], v % 5 === 0 ? 'https://www.google.com/' : null, null);
          if (v % 3 === 0) ins.run(ts, 'section', pages[0], sections[v % sections.length], visitor, null, null, null, null, null);
          if (v % 11 === 0) ins.run(ts, 'add_to_cart', pages[0], 'menu', visitor, null, null, null, null, null);
          if (v % 23 === 0) ins.run(ts, 'reserve_start', pages[0], 'reserve', visitor, null, null, null, null, null);
        }
      }
    });
    tx();
    console.log('• demo: analytics events seeded (14 days)');
  }
};

console.log('Seeding Kaadhale database…');
seedSettings();
seedMenu();
seedTables();
seedAdmin();
// NOTE: sample reviews are intentionally NOT seeded — the brief asks for no fake reviews.
seedDemo();
console.log('Done.');
