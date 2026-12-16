'use strict';
/**
 * Reservations + Orders API.
 *  - Reservation fee ₹100, slots 2 hours, 7:00–23:00. Only reservable tables
 *    (65% of the floor) are offered. Prices are computed on the SERVER only.
 *  - Checkout accepts delivery / takeaway / dine-in. Payment is processed by
 *    server/payments.js (simulated gateway by default).
 */
const express = require('express');
const rateLimit = require('express-rate-limit');
const crypto = require('crypto');
const { db, now } = require('../db');
const S = require('../security');
const payments = require('../payments');
const { sendMail } = require('../mailer');

const router = express.Router();
const writeLimiter = rateLimit({ windowMs: 10 * 60e3, max: 40, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many requests. Please wait a few minutes.' } });

const SLOTS = [];
for (let h = 7; h <= 21; h++) SLOTS.push(String(h).padStart(2, '0') + ':00');
const SLOT_HOURS = 2;
const RESERVATION_FEE = 100;
const TAX_RATE = 0.05;
const DELIVERY_FEE = 40;
const MAX_PARTY = 12;

/* The restaurant runs on IST (UTC+5:30) — "today" and "now" must be computed there, not in server-UTC. */
const IST_OFFSET_MS = 5.5 * 3600e3;
const istNow = (nowMs = Date.now()) => new Date(nowMs + IST_OFFSET_MS);
const istDate = (nowMs = Date.now()) => istNow(nowMs).toISOString().slice(0, 10);   // YYYY-MM-DD in IST
const istHour = (nowMs = Date.now()) => istNow(nowMs).getUTCHours();                   // 0–23 in IST
/** milliseconds until a date+slot (IST) starts */
const slotStartMs = (date, slot) => Date.parse(`${date}T${slot}:00+05:30`);

/* --------------------------- availability --------------------------- */
function slotAvailability(date) {
  const tables = db.prepare('SELECT table_no, seats, zone FROM restaurant_tables WHERE reservable = 1 ORDER BY table_no').all();
  const booked = db.prepare("SELECT table_no, slot FROM reservations WHERE date = ? AND status IN ('confirmed','seated')").all(date);
  const taken = new Set(booked.map(b => b.table_no + '|' + b.slot));
  return SLOTS.map((slot) => {
    let free = 0, freeSeats = 0, maxParty = 0;
    for (const t of tables) {
      if (!taken.has(t.table_no + '|' + slot)) { free++; freeSeats += t.seats; if (t.seats < 2) continue; }
    }
    // best contiguous party capability for this slot
    return { slot, freeTables: free, label: slotLabel(slot) };
  });
}
const slotLabel = (s) => {
  const h = parseInt(s.slice(0, 2), 10);
  const end = String(h + SLOT_HOURS).padStart(2, '0') + ':00';
  const f = (x) => { const hh = parseInt(x.slice(0, 2), 10); return (hh % 12 || 12) + (hh >= 12 ? ' PM' : ' AM'); };
  return `${f(s)} – ${f(end)}`;
};

/** Earliest table that fits the party in this slot (smallest adequate table). */
function pickTable(date, slot, partySize) {
  const tables = db.prepare('SELECT table_no, seats FROM restaurant_tables WHERE reservable = 1 AND seats >= ? ORDER BY seats ASC, table_no ASC').all(partySize);
  const booked = new Set(db.prepare("SELECT table_no FROM reservations WHERE date = ? AND slot = ? AND status IN ('confirmed','seated')").all(date, slot).map(r => r.table_no));
  return tables.find(t => !booked.has(t.table_no)) || null;
}

/* ------------------------------ GET availability ------------------------------ */
router.get('/availability', (req, res) => {
  const date = String(req.query.date || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return res.status(400).json({ error: 'Choose a date.' });
  const today = istDate();
  if (date < today) return res.status(400).json({ error: 'That date has already passed.' });
  const max = istDate(Date.now() + 30 * 86400e3);
  if (date > max) return res.status(400).json({ error: 'Reservations open only 30 days ahead.' });
  const partySize = S.clampInt(req.query.party, 1, MAX_PARTY, 2);
  const tables = db.prepare('SELECT table_no, seats, zone FROM restaurant_tables WHERE reservable = 1 AND seats >= ? ORDER BY seats, table_no').all(partySize);
  const booked = db.prepare("SELECT table_no, slot FROM reservations WHERE date = ? AND status IN ('confirmed','seated')").all(date);
  const taken = new Set(booked.map(b => b.table_no + '|' + b.slot));
  const nowH = istHour();
  const isToday = date === today;
  const slots = SLOTS.map((slot) => {
    const h = parseInt(slot.slice(0, 2), 10);
    const avail = tables.some(t => !taken.has(t.table_no + '|' + slot));
    return { slot, label: slotLabel(slot), available: avail && !(isToday && h <= nowH), fee: RESERVATION_FEE };
  });
  res.json({
    date, partySize, fee: RESERVATION_FEE, slotHours: SLOT_HOURS, maxParty: MAX_PARTY,
    reservableTables: db.prepare('SELECT COUNT(*) n FROM restaurant_tables WHERE reservable = 1').get().n,
    totalTables: db.prepare('SELECT COUNT(*) n FROM restaurant_tables').get().n,
    slots
  });
});

/* ------------------------------ create reservation ------------------------------ */
router.post('/reserve', writeLimiter, S.requireVerified, S.csrfProtect, async (req, res) => {
  const date = String((req.body && req.body.date) || '');
  const slot = String((req.body && req.body.slot) || '');
  const partySize = S.clampInt(req.body && req.body.partySize, 1, MAX_PARTY, 0);
  const method = String((req.body && req.body.paymentMethod) || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return res.status(400).json({ error: 'Choose a date.' });
  const today = istDate();
  if (date < today) return res.status(400).json({ error: 'That date has already passed.' });
  if (date > istDate(Date.now() + 30 * 86400e3)) return res.status(400).json({ error: 'Reservations open only 30 days ahead.' });
  if (!SLOTS.includes(slot)) return res.status(400).json({ error: 'Choose a time slot between 7 AM and 9 PM.' });
  if (date === today && parseInt(slot.slice(0, 2), 10) <= istHour()) return res.status(400).json({ error: 'That slot has already started. Please choose a later slot or another day.' });
  if (!partySize) return res.status(400).json({ error: 'Tell us how many guests are coming.' });

  const activeForUser = db.prepare("SELECT COUNT(*) n FROM reservations WHERE user_id = ? AND date = ? AND status = 'confirmed'").get(req.user.id, date).n;
  if (activeForUser >= 3) return res.status(400).json({ error: 'You already have 3 reservations for this day. Call us for larger bookings.' });

  const pay = payments.createPayment({
    method, amount: RESERVATION_FEE, purpose: 'reservation',
    card: req.body.card, upi: req.body.upi
  });
  if (!pay.ok) return res.status(400).json({ error: pay.error });

  // Race-safe booking inside an immediate transaction
  const book = db.transaction(() => {
    const table = pickTable(date, slot, partySize);
    if (!table) return null;
    const resNo = 'KDR-' + crypto.randomBytes(3).toString('hex').toUpperCase() + '-' + String(Date.now()).slice(-4);
    db.prepare(`INSERT INTO reservations (res_no, user_id, date, slot, party_size, table_no, fee, payment_method, payment_ref, payment_status, status, created_at)
      VALUES (?,?,?,?,?,?,?,?,?, 'paid', 'confirmed', ?)`).run(resNo, req.user.id, date, slot, partySize, table.table_no, RESERVATION_FEE, method, pay.ref, now());
    return { resNo, tableNo: table.table_no };
  });
  let booked;
  try { booked = book.immediate(); } catch (e) { booked = null; }
  if (!booked) return res.status(409).json({ error: 'Sorry — that slot just filled up. Please pick another slot.' });

  await sendMail({
    to: req.user.email, subject: `Your KAADHALE table is booked — ${booked.resNo}`,
    text: `Namaste ${req.user.name},\n\nYour table is confirmed.\n\nReservation no: ${booked.resNo}\nTable: ${booked.tableNo} (${partySize} guest${partySize > 1 ? 's' : ''})\nDate: ${date}\nTime: ${slotLabel(slot)} (2-hour slot)\nReservation fee: ₹${RESERVATION_FEE} paid (${pay.ref}) — fully adjusted against your bill.\n\nPlease arrive within 15 minutes of your slot; after that the table may be released. To cancel and get a full refund, do so more than 2 hours before the slot from Your Account → Reservations, or call +91 88857 01851.\n\n— KAADHALE, Sarojini Devi Road, Secunderabad`
  });
  S.audit(req.user.email, 'reservation_created', { resNo: booked.resNo, date, slot, table: booked.tableNo });

  res.status(201).json({
    ok: true, reservation: {
      resNo: booked.resNo, tableNo: booked.tableNo, date, slot, slotLabel: slotLabel(slot),
      partySize, fee: RESERVATION_FEE, paymentRef: pay.ref, paymentMethod: method, status: 'confirmed'
    }
  });
});

/* ------------------------------ my reservations ------------------------------ */
router.get('/reservations', S.requireAuth, (req, res) => {
  const rows = db.prepare('SELECT * FROM reservations WHERE user_id = ? ORDER BY date DESC, slot DESC').all(req.user.id);
  res.json({
    reservations: rows.map(r => ({
      id: r.id, resNo: r.res_no, date: r.date, slot: r.slot, slotLabel: slotLabel(r.slot), partySize: r.party_size,
      tableNo: r.table_no, fee: r.fee, status: r.status, paymentRef: r.payment_ref, createdAt: r.created_at,
      canCancel: r.status === 'confirmed' && slotStartMs(r.date, r.slot) - Date.now() > 2 * 3600e3
    }))
  });
});

router.post('/reservations/:id/cancel', writeLimiter, S.requireAuth, S.csrfProtect, (req, res) => {
  const id = S.clampInt(req.params.id, 1, 1e9, 0);
  const r = db.prepare('SELECT * FROM reservations WHERE id = ? AND user_id = ?').get(id, req.user.id);
  if (!r) return res.status(404).json({ error: 'Reservation not found.' });
  if (r.status !== 'confirmed') return res.status(400).json({ error: 'This reservation is already ' + r.status + '.' });
  const early = slotStartMs(r.date, r.slot) - Date.now() > 2 * 3600e3;
  db.prepare('UPDATE reservations SET status = ?, cancelled_at = ?, payment_status = ? WHERE id = ?')
    .run(early ? 'cancelled' : 'cancelled_late', now(), early ? 'refunded' : 'not_refunded', id);
  S.audit(req.user.email, 'reservation_cancelled', { resNo: r.res_no, refunded: early });
  res.json({
    ok: true, refunded: early,
    message: early
      ? `Reservation ${r.res_no} cancelled. Your ₹${r.fee} fee will be refunded within 5–7 working days.`
      : `Reservation ${r.res_no} cancelled. As it is within 2 hours of the slot, the ₹${r.fee} fee is not refundable.`
  });
});

/* ------------------------------ orders ------------------------------ */
const ORDER_TYPES = new Set(['delivery', 'takeaway', 'dinein']);

router.post('/orders', writeLimiter, S.requireVerified, S.csrfProtect, async (req, res) => {
  const b = req.body || {};
  const type = String(b.type || '');
  if (!ORDER_TYPES.has(type)) return res.status(400).json({ error: 'Choose delivery, takeaway or dine-in.' });
  if (!Array.isArray(b.items) || b.items.length === 0) return res.status(400).json({ error: 'Your cart is empty.' });
  if (b.items.length > 40) return res.status(400).json({ error: 'Too many items in one order.' });

  // Validate items against DB and price them server-side
  const getItem = db.prepare('SELECT id, name, price, available FROM menu_items WHERE id = ?');
  const lines = [];
  for (const raw of b.items) {
    const id = S.clampInt(raw && raw.id, 1, 1e9, 0);
    const qty = S.clampInt(raw && raw.qty, 1, 20, 0);
    if (!id || !qty) return res.status(400).json({ error: 'Invalid item in your cart.' });
    const item = getItem.get(id);
    if (!item) return res.status(400).json({ error: 'An item in your cart is no longer on the menu. Please refresh your cart.' });
    if (!item.available) return res.status(400).json({ error: `“${item.name}” is currently unavailable. Please remove it from your cart.` });
    lines.push({ id: item.id, name: item.name, price: item.price, qty });
  }

  const phone = S.cleanPhone(b.phone);
  if (!phone) return res.status(400).json({ error: 'Enter a valid 10-digit mobile number for order updates.' });
  let address = null;
  if (type === 'delivery') {
    address = S.cleanText(b.address, 300);
    if (address.length < 15) return res.status(400).json({ error: 'Please enter a complete delivery address (house, street, area, landmark).' });
  }
  const notes = S.cleanText(b.notes || '', 300);
  const method = String(b.paymentMethod || '');
  const consent = !!b.consent;
  if (!consent) return res.status(400).json({ error: 'Please accept the Terms and Refund Policy to place the order.' });

  const subtotal = lines.reduce((s, l) => s + l.price * l.qty, 0);
  const tax = Math.round(subtotal * TAX_RATE);
  const deliveryFee = type === 'delivery' ? DELIVERY_FEE : 0;
  const total = subtotal + tax + deliveryFee;

  const pay = payments.createPayment({ method, amount: total, card: b.card, upi: b.upi, purpose: 'order' });
  if (!pay.ok) return res.status(400).json({ error: pay.error });

  const orderNo = 'KDO-' + crypto.randomBytes(3).toString('hex').toUpperCase() + '-' + String(Date.now()).slice(-4);
  const ts = now();
  const eta = type === 'delivery' ? 40 : 25;
  const hist = JSON.stringify([{ s: 'placed', t: ts }]);
  const create = db.transaction(() => {
    const oid = db.prepare(`INSERT INTO orders (order_no, user_id, type, status, subtotal, tax, delivery_fee, total, payment_method, payment_ref, payment_status, payment_last4, address, phone, notes, eta_minutes, status_history, created_at, updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(orderNo, req.user.id, type, 'placed', subtotal, tax, deliveryFee, total, method, pay.ref, 'paid', pay.last4 || null, address, phone, notes || null, eta, hist, ts, ts).lastInsertRowid;
    const insI = db.prepare('INSERT INTO order_items (order_id, menu_item_id, name, price, qty) VALUES (?,?,?,?,?)');
    for (const l of lines) insI.run(oid, l.id, l.name, l.price, l.qty);
    return oid;
  });
  const orderId = create.immediate();

  await sendMail({
    to: req.user.email, subject: `KAADHALE order ${orderNo} confirmed — ₹${total}`,
    text: `Namaste ${req.user.name},\n\nThank you for your order!\n\nOrder: ${orderNo}\nType: ${type}\n${lines.map(l => `  ${l.qty} × ${l.name} — ₹${l.price * l.qty}`).join('\n')}\n\nSubtotal: ₹${subtotal}\nGST (5%): ₹${tax}${deliveryFee ? `\nDelivery fee: ₹${deliveryFee}` : ''}\nTotal paid: ₹${total} (${pay.ref})\n\nWe will let you know as soon as the kitchen accepts your order. Track it any time in Your Account → Orders.\n\n— KAADHALE, Secunderabad`
  });
  S.audit(req.user.email, 'order_placed', { orderNo, total, type });

  res.status(201).json({
    ok: true, order: {
      id: orderId, orderNo, type, status: 'placed', subtotal, tax, deliveryFee, total,
      paymentMethod: method, paymentRef: pay.ref, paymentLast4: pay.last4 || null, etaMinutes: eta,
      items: lines, address, phone, notes, createdAt: ts
    }
  });
});

router.get('/orders', S.requireAuth, (req, res) => {
  const rows = db.prepare('SELECT * FROM orders WHERE user_id = ? ORDER BY id DESC LIMIT 50').all(req.user.id);
  const items = db.prepare('SELECT order_id, menu_item_id, name, price, qty FROM order_items WHERE order_id IN (SELECT id FROM orders WHERE user_id = ?)').all(req.user.id);
  const byOrder = {};
  for (const it of items) (byOrder[it.order_id] = byOrder[it.order_id] || []).push(it);
  res.json({
    orders: rows.map(o => ({
      id: o.id, orderNo: o.order_no, type: o.type, status: o.status, subtotal: o.subtotal, tax: o.tax,
      deliveryFee: o.delivery_fee, total: o.total, paymentMethod: o.payment_method, paymentRef: o.payment_ref,
      paymentLast4: o.payment_last4, address: o.address, phone: o.phone, notes: o.notes, etaMinutes: o.eta_minutes,
      statusHistory: JSON.parse(o.status_history || '[]'), createdAt: o.created_at, items: byOrder[o.id] || []
    }))
  });
});

module.exports = router;
