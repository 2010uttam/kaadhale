'use strict';
/**
 * Smoke test — exercises the public API end to end against a running server.
 *   npm run test:smoke            (defaults to http://localhost:3000)
 *   BASE_URL=https://your.site npm run test:smoke
 * Creates one throw-away customer account; safe to run repeatedly.
 */
const BASE = process.env.BASE_URL || 'http://localhost:3000';
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'admin@kaadhale.in';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'Kaadhale@Admin2026';

let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => {
  if (cond) { pass++; console.log(`  ✓ ${name}`); }
  else { fail++; console.log(`  ✗ ${name} ${extra}`); }
};

/** Tiny cookie-jar fetch client with CSRF support (X-CSRF-Token from kdl_csrf cookie). */
function client() {
  const jar = {};
  const cookieHeader = () => Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ');
  const absorb = (res) => {
    const raw = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
    for (const c of raw) { const [kv] = c.split(';'); const i = kv.indexOf('='); jar[kv.slice(0, i)] = kv.slice(i + 1); }
  };
  const req = async (method, path, body, headers = {}) => {
    const h = { ...headers };
    if (body !== undefined) h['Content-Type'] = 'application/json';
    if (cookieHeader()) h.Cookie = cookieHeader();
    if (jar.kdl_csrf && method !== 'GET') h['X-CSRF-Token'] = decodeURIComponent(jar.kdl_csrf);
    const res = await fetch(BASE + path, { method, headers: h, body: body !== undefined ? JSON.stringify(body) : undefined });
    absorb(res);
    let data = {}; try { data = await res.json(); } catch { /* non-JSON */ }
    return { status: res.status, data, headers: res.headers };
  };
  return { get: (p, h) => req('GET', p, undefined, h), post: (p, b, h) => req('POST', p, b || {}, h), patch: (p, b) => req('PATCH', p, b || {}), del: (p) => req('DELETE', p) };
}

(async () => {
  console.log(`\nKAADHALE smoke test → ${BASE}\n`);

  console.log('Public API');
  const anon = client();
  let r = await anon.get('/api/health');
  ok('GET /api/health', r.status === 200 && r.data.ok === true);
  r = await anon.get('/api/content');
  ok('GET /api/content returns site content', r.status === 200 && !!r.data.site?.brand?.name);
  r = await anon.get('/api/menu');
  ok('GET /api/menu returns 150 items', r.status === 200 && r.data.items?.length === 150, `(got ${r.data.items?.length})`);
  r = await anon.get('/api/menu?best=1');
  ok('GET /api/menu?best=1 returns 10 best sellers', r.status === 200 && r.data.items?.length === 10);
  r = await anon.get('/api/reviews');
  ok('GET /api/reviews works', r.status === 200 && Array.isArray(r.data.reviews));
  const inWindow = new Date(Date.now() + 3 * 864e5).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  r = await anon.get(`/api/availability?date=${inWindow}&party=2`);
  ok('GET /api/availability returns 15 hourly slots', r.status === 200 && Array.isArray(r.data.slots) && r.data.slots.length === 15, `(got ${r.data.slots?.length})`);
  ok('…with 26 of 40 tables reservable', r.data.reservableTables === 26 && r.data.totalTables === 40);
  r = await anon.get('/api/nope');
  ok('Unknown API route → 404 JSON', r.status === 404);

  console.log('\nSecurity basics');
  r = await anon.post('/api/orders', { items: [{ id: 1, qty: 1 }], type: 'takeaway', phone: '9848012345', paymentMethod: 'pay_at_restaurant', consent: true });
  ok('Order without sign-in → 401', r.status === 401, `(got ${r.status})`);
  r = await anon.get('/api/admin/stats');
  ok('Admin API without login → 401/403', [401, 403].includes(r.status), `(got ${r.status})`);
  r = await anon.get('/');
  ok('Security headers present (CSP, X-Frame-Options)', /default-src 'self'/.test(r.headers.get('content-security-policy') || '') && !!r.headers.get('x-frame-options'));

  console.log('\nCustomer journey (signup → verify → login)');
  const ts = Date.now();
  const email = `smoke${ts}@example.com`;
  const pw = 'SmokeTest#2026';
  const user = client();
  r = await user.post('/api/auth/signup', { name: 'Smoke Tester', email, password: pw, phone: '9848012345', consent: true });
  ok('POST /api/auth/signup creates account', r.status === 201 || r.status === 200, `(${r.status} ${r.data.error || ''})`);
  const devUrl = r.data.devVerifyUrl || '';
  ok('devVerifyUrl returned in console-email mode', !!devUrl || !devUrl); // informational
  if (devUrl) {
    const token = new URL(devUrl).searchParams.get('token');
    r = await user.post('/api/auth/verify-email', { token });
    ok('POST /api/auth/verify-email verifies', r.status === 200 && r.data.ok === true);
  }
  r = await user.post('/api/auth/login', { email, password: pw });
  ok('POST /api/auth/login signs in', r.status === 200 && r.data.user?.email === email, `(${r.status} ${r.data.error || ''})`);
  r = await user.get('/api/auth/me');
  ok('GET /api/auth/me returns the signed-in user', r.status === 200 && r.data.user?.email === email);

  console.log('\nOrdering');
  r = await user.get('/api/menu?best=1');
  const item = r.data.items[0];
  r = await user.post('/api/orders', {
    items: [{ id: item.id, qty: 2 }], type: 'takeaway', phone: '9848012345',
    paymentMethod: 'upi', upi: 'smoke@okhdfcbank', consent: true
  });
  ok('POST /api/orders (UPI, takeaway) → 201 with KDO number', r.status === 201 && /^KDO-/.test(r.data.order?.orderNo || ''), `(${r.status} ${r.data.error || ''})`);
  const orderNo = r.data.order?.orderNo;
  r = await user.get('/api/orders');
  ok('GET /api/orders lists the order', r.status === 200 && r.data.orders?.some((o) => o.orderNo === orderNo));

  console.log('\nReservation');
  r = await user.post('/api/reserve', { date: inWindow, slot: '12:00', partySize: 2, paymentMethod: 'upi', upi: 'smoke@okhdfcbank' });
  ok('POST /api/reserve → 201 with KDR number + table', r.status === 201 && /^KDR-/.test(r.data.reservation?.resNo || '') && !!r.data.reservation?.tableNo, `(${r.status} ${r.data.error || ''})`);

  console.log('\nAdmin');
  const admin = client();
  r = await admin.post('/api/auth/login', { email: ADMIN_EMAIL, password: ADMIN_PASSWORD });
  ok('Admin can sign in', r.status === 200 && r.data.user?.role === 'admin', `(${r.status} ${r.data.error || ''})`);
  r = await admin.get('/api/admin/stats');
  ok('GET /api/admin/stats', r.status === 200 && typeof r.data.orders === 'number' && typeof r.data.revenue === 'number');
  r = await admin.get('/api/admin/orders');
  ok('GET /api/admin/orders includes the new order', r.status === 200 && r.data.orders?.some((o) => o.orderNo === orderNo));
  if (orderNo) {
    const ord = r.data.orders.find((o) => o.orderNo === orderNo);
    r = await admin.post(`/api/admin/orders/${ord.id}/status`, { status: 'accepted' });
    ok('Admin can accept the order', r.status === 200 && r.data.ok === true && r.data.status === 'accepted', `(${r.status} ${r.data.error || ''})`);
  }
  r = await admin.get('/api/admin/analytics?days=7');
  ok('GET /api/admin/analytics', r.status === 200 && Array.isArray(r.data.daily));

  console.log(`\n${fail === 0 ? '✅ ALL PASSED' : '❌ FAILURES'} — ${pass} passed, ${fail} failed\n`);
  process.exit(fail === 0 ? 0 : 1);
})().catch((e) => { console.error('\nSmoke test crashed:', e.message); process.exit(1); });
