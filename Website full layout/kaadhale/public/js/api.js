/* KAADHALE — API client, CSRF handling, consent-gated analytics, small utils */

export const store = {
  get(key, fallback = null) {
    try { const v = localStorage.getItem(key); return v === null ? fallback : JSON.parse(v); } catch { return fallback; }
  },
  set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch {} },
  del(key) { try { localStorage.removeItem(key); } catch {} }
};

export const escapeHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const fmtRs = (n) => '₹' + Number(n || 0).toLocaleString('en-IN');
export const fmtDate = (iso, opts = { day: 'numeric', month: 'short', year: 'numeric' }) => {
  try { return new Date(iso).toLocaleDateString('en-IN', opts); } catch { return iso; }
};
export const fmtDateTime = (iso) => {
  try { return new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }); } catch { return iso; }
};
export const debounce = (fn, ms = 250) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };

const getCookie = (name) => {
  const m = document.cookie.split('; ').find((c) => c.startsWith(name + '='));
  return m ? decodeURIComponent(m.slice(name.length + 1)) : '';
};

/** fetch wrapper: JSON in/out, sends CSRF header, never throws on HTTP errors (returns {ok,status,data}) */
export async function api(path, { method = 'GET', body, headers = {} } = {}) {
  const opts = { method, credentials: 'same-origin', headers: { Accept: 'application/json', ...headers } };
  if (body !== undefined) {
    opts.headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(body);
  }
  if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
    const csrf = getCookie('kdl_csrf');
    if (csrf) opts.headers['X-CSRF-Token'] = csrf;
  }
  try {
    const res = await fetch('/api' + path, opts);
    let data = null;
    try { data = await res.json(); } catch {}
    return { ok: res.ok, status: res.status, data: data || {} };
  } catch {
    return { ok: false, status: 0, data: { error: 'You appear to be offline. Check your connection and try again.' } };
  }
}

/* ───────────── consent-gated first-party analytics ───────────── */
const consent = () => store.get('kdl_consent', null);
let visitor = store.get('kdl_visitor', null);
if (!visitor) { visitor = Math.random().toString(36).slice(2, 12); store.set('kdl_visitor', visitor); }

// Capture UTM parameters from the landing URL and keep them for the session.
const UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'];
(function captureUtm() {
  const params = new URLSearchParams(location.search);
  const found = {};
  let any = false;
  for (const k of UTM_KEYS) { const v = params.get(k); if (v) { found[k] = v.slice(0, 60); any = true; } }
  if (any) { store.set('kdl_utm', { ...found, referrer: document.referrer.slice(0, 140) || null }); }
})();

export function track(type, data = {}) {
  if (consent() !== 'all') return;
  const utm = store.get('kdl_utm', {}) || {};
  const payload = {
    type, visitor,
    page: (location.hash || '#/').slice(0, 80),
    referrer: utm.referrer || null,
    ...Object.fromEntries(UTM_KEYS.map((k) => [k, utm[k] || null])),
    ...data
  };
  try {
    fetch('/api/events', {
      method: 'POST', credentials: 'same-origin', keepalive: true,
      headers: { 'Content-Type': 'application/json', 'X-Analytics-Consent': '1' },
      body: JSON.stringify(payload)
    }).catch(() => {});
  } catch {}
}

/* ───────────── cart (localStorage) ───────────── */
const CART_KEY = 'kdl_cart';
export const cart = {
  all() { return store.get(CART_KEY, []); },
  save(items) { store.set(CART_KEY, items); document.dispatchEvent(new CustomEvent('cart:change')); },
  add(id, qty = 1) {
    const items = cart.all();
    const found = items.find((i) => i.id === id);
    if (found) found.qty = Math.min(20, found.qty + qty); else items.push({ id, qty: Math.min(20, qty) });
    cart.save(items);
  },
  setQty(id, qty) {
    let items = cart.all();
    if (qty <= 0) items = items.filter((i) => i.id !== id);
    else { const f = items.find((i) => i.id === id); if (f) f.qty = Math.min(20, qty); }
    cart.save(items);
  },
  remove(id) { cart.save(cart.all().filter((i) => i.id !== id)); },
  clear() { cart.save([]); },
  count() { return cart.all().reduce((s, i) => s + i.qty, 0); }
};
