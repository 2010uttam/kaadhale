/* ==========================================================================
   KAADHALE — Admin panel (only reachable with an admin session; every API
   call is checked server-side with requireAdmin + CSRF.)
   Tabs: Overview · Orders · Reservations · Menu · Content · Design ·
         Reviews · Messages · Customers · Analytics · Audit log
   ========================================================================== */
import { api, escapeHtml as esc, fmtRs, fmtDate, fmtDateTime, store } from './api.js';
import { icon, stars } from './icons.js';
import { toast, openModal, formAlert, busy, bindPasswordToggles } from './ui.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const state = { user: null, tab: 'overview', content: null, ordersFilter: 'placed', analyticsDays: 14, menuQ: '' };

/* ───────────── boot ───────────── */
async function boot() {
  const me = await api('/auth/me');
  if (me.ok && me.data.user && me.data.user.role === 'admin') { state.user = me.data.user; renderShell(); return; }
  renderLogin();
}

function renderLogin(message) {
  $('#admin-root').innerHTML = `
    <div class="login-wrap">
      <div class="card login-card">
        <img src="img/logo.png" alt="KAADHALE">
        <h1>Admin sign in</h1>
        <p class="hint">This area is for the Kaadhale team only. Every action is logged.</p>
        <div id="ali-msg" aria-live="polite"></div>
        <form id="admin-login" novalidate>
          <div class="form-field"><label for="al-email">Admin email</label><input id="al-email" type="email" autocomplete="username" required></div>
          <div class="form-field"><label for="al-pw">Password</label>
            <div class="pw-wrap"><input id="al-pw" type="password" autocomplete="current-password" required><button type="button" class="pw-toggle" aria-label="Show password">${icon('eye')}</button></div></div>
          <button class="btn btn-primary btn-block btn-lg" type="submit" data-busy-text="Signing in…">${icon('shield')} Sign in</button>
        </form>
        <p class="hint" style="text-align:center;margin-top:14px;font-size:12px"><a class="link" href="/">← Back to the website</a></p>
      </div>
    </div>`;
  bindPasswordToggles($('#admin-root'));
  if (message) formAlert($('#ali-msg'), message, 'error');
  $('#admin-login').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector('button[type="submit"]'); busy(btn, true);
    const r = await api('/auth/login', { method: 'POST', body: { email: $('#al-email').value.trim(), password: $('#al-pw').value } });
    busy(btn, false);
    if (!r.ok) { formAlert($('#ali-msg'), r.data.error || 'Could not sign in.', 'error'); return; }
    if (r.data.user.role !== 'admin') {
      await api('/auth/logout', { method: 'POST' });
      formAlert($('#ali-msg'), 'That account is not an admin account. Please use the admin email.', 'error'); return;
    }
    state.user = r.data.user; renderShell();
  });
}

/* ───────────── shell ───────────── */
const TABS = [
  ['overview', 'Overview', 'chart'], ['orders', 'Orders', 'bag'], ['reservations', 'Reservations', 'reserve'],
  ['menu', 'Menu & prices', 'menu'], ['content', 'Website text', 'edit'], ['design', 'Design', 'sparkle'],
  ['reviews', 'Reviews', 'star'], ['messages', 'Messages', 'mail'], ['customers', 'Customers', 'users'],
  ['analytics', 'Analytics', 'chart'], ['audit', 'Audit log', 'shield'], ['security', 'Security notes', 'shield']
];

function renderShell() {
  $('#admin-root').innerHTML = `
    <div class="admin-shell">
      <aside class="admin-side" aria-label="Admin sections">
        <div class="admin-brand"><img src="img/logo.png" alt=""><div><b>KAADHALE</b><span>Admin panel</span></div></div>
        ${TABS.map(([id, label, ic]) => `<button class="admin-nav-btn" data-tab="${id}" aria-current="${state.tab === id}">${icon(ic)}<span>${label}</span><span class="count" data-count="${id}" hidden></span></button>`).join('')}
        <div class="spacer"></div>
        <a class="admin-nav-btn" href="/" target="_blank" rel="noopener">${icon('arrowRight')}<span>View website</span></a>
        <button class="admin-nav-btn" id="admin-logout">${icon('logout')}<span>Sign out</span></button>
      </aside>
      <main class="admin-main" id="admin-main"></main>
    </div>`;

  $$('.admin-nav-btn[data-tab]').forEach((b) => b.addEventListener('click', () => { state.tab = b.dataset.tab; $$('.admin-nav-btn').forEach((x) => x.setAttribute('aria-current', x === b ? 'true' : 'false')); drawTab(); }));
  $('#admin-logout').addEventListener('click', async () => {
    await api('/auth/logout', { method: 'POST' });
    state.user = null; renderLogin('Signed out.');
  });
  drawTab();
}

const header = (title, sub) => `
  <div class="admin-head">
    <div><h1>${esc(title)}</h1><p>${esc(sub)}</p></div>
    <div class="who"><b>${esc(state.user.name)}</b>${esc(state.user.email)} · admin</div>
  </div>`;

async function drawTab() {
  const main = $('#admin-main');
  main.innerHTML = `<div class="loading-block"><span class="spinner"></span></div>`;
  try {
    if (state.tab === 'overview') await drawOverview(main);
    else if (state.tab === 'orders') await drawOrders(main);
    else if (state.tab === 'reservations') await drawReservations(main);
    else if (state.tab === 'menu') await drawMenu(main);
    else if (state.tab === 'content') await drawContent(main);
    else if (state.tab === 'design') await drawDesign(main);
    else if (state.tab === 'reviews') await drawReviews(main);
    else if (state.tab === 'messages') await drawMessages(main);
    else if (state.tab === 'customers') await drawCustomers(main);
    else if (state.tab === 'analytics') await drawAnalytics(main);
    else if (state.tab === 'audit') await drawAudit(main);
    else if (state.tab === 'security') drawSecurity(main);
  } catch (e) {
    console.error(e);
    main.innerHTML = `<div class="alert alert-error">${icon('alert')}<span>Something went wrong loading this section: ${esc(e.message || e)}</span></div>`;
  }
  refreshCounts();
}

async function refreshCounts() {
  const r = await api('/admin/stats');
  if (!r.ok) return;
  const s = r.data;
  const set = (id, n) => { const el = $(`[data-count="${id}"]`); if (el) { el.hidden = !n; el.textContent = n; } };
  set('orders', s.pendingOrders);
  set('reviews', s.pendingReviews);
  set('messages', s.newMessages);
}

/* ───────────── OVERVIEW ───────────── */
async function drawOverview(main) {
  const r = await api('/admin/stats');
  if (!r.ok) { main.innerHTML = `<div class="alert alert-error">${icon('alert')}<span>${esc(r.data.error || 'Could not load stats')}</span></div>`; return; }
  const s = r.data;
  const a = await api('/admin/analytics?days=14');
  const daily = a.ok ? a.data.daily : [];
  main.innerHTML = `
    ${header('Overview', `Today is ${new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}`)}
    <div class="kpis">
      <div class="kpi">${icon('bag')}<b>${s.ordersToday}</b><span>orders today</span></div>
      <div class="kpi">${icon('cash')}<b>${fmtRs(s.revenueToday)}</b><span>revenue today</span></div>
      <div class="kpi ${s.pendingOrders ? 'warn' : ''}">${icon('bell')}<b>${s.pendingOrders}</b><span>orders waiting to be accepted</span></div>
      <div class="kpi">${icon('reserve')}<b>${s.reservations}</b><span>reservations (all time)</span></div>
      <div class="kpi">${icon('cash')}<b>${fmtRs(s.revenue)}</b><span>total revenue</span></div>
      <div class="kpi">${icon('users')}<b>${s.customers}</b><span>registered customers</span></div>
      <div class="kpi ${s.pendingReviews ? 'warn' : ''}">${icon('star')}<b>${s.pendingReviews}</b><span>reviews to moderate</span></div>
      <div class="kpi ${s.newMessages ? 'warn' : ''}">${icon('mail')}<b>${s.newMessages}</b><span>new messages</span></div>
    </div>
    <div class="admin-grid">
      <div class="admin-card">
        <h2>Last 14 days</h2>
        <p class="sub">Page views and orders per day (analytics are consent-gated).</p>
        <div class="chart-wrap">${LineChart(daily, [{ key: 'pv', label: 'Page views', color: 'var(--c-primary)' }, { key: 'orders', label: 'Orders', color: 'var(--c-green)' }])}</div>
        <div class="chart-legend"><span><i style="background:var(--c-primary)"></i>Page views</span><span><i style="background:var(--c-green)"></i>Orders</span></div>
      </div>
      <div class="admin-card">
        <h2>Quick actions</h2>
        <p class="sub">The things you'll do most days.</p>
        <div style="display:flex;flex-direction:column;gap:9px">
          <button class="btn btn-primary" id="ov-orders">${icon('bag')} Review ${s.pendingOrders} new order${s.pendingOrders === 1 ? '' : 's'}</button>
          <button class="btn btn-soft" id="ov-menu">${icon('edit')} Edit prices & availability</button>
          <button class="btn btn-soft" id="ov-reviews">${icon('star')} Moderate reviews (${s.pendingReviews})</button>
          <button class="btn btn-ghost" id="ov-content">${icon('edit')} Change website text</button>
        </div>
        <div class="divider-dot" style="margin:18px 0 12px">At a glance</div>
        <div class="sum-row"><span>Menu items live</span><span>${s.menuItems - s.unavailableItems} of ${s.menuItems}</span></div>
        <div class="sum-row"><span>Items marked unavailable</span><span>${s.unavailableItems}</span></div>
        <div class="sum-row"><span>Reservation fees collected</span><span>${fmtRs(s.reservationFees)}</span></div>
      </div>
    </div>`;
  const go = (tab) => () => { state.tab = tab; $$('.admin-nav-btn').forEach((x) => x.setAttribute('aria-current', x.dataset.tab === tab ? 'true' : 'false')); drawTab(); };
  $('#ov-orders').addEventListener('click', () => { state.ordersFilter = 'placed'; go('orders')(); });
  $('#ov-menu').addEventListener('click', go('menu'));
  $('#ov-reviews').addEventListener('click', go('reviews'));
  $('#ov-content').addEventListener('click', go('content'));
}

/* tiny dependency-free SVG line chart */
function LineChart(rows, series) {
  const W = 720, H = 220, P = { l: 34, r: 12, t: 14, b: 26 };
  if (!rows.length) return '<p class="sub">No data yet.</p>';
  const max = Math.max(1, ...rows.flatMap((r) => series.map((s) => r[s.key] || 0)));
  const iw = W - P.l - P.r, ih = H - P.t - P.b;
  const x = (i) => P.l + (rows.length === 1 ? iw / 2 : (i / (rows.length - 1)) * iw);
  const y = (v) => P.t + ih - (v / max) * ih;
  let g = '';
  for (let i = 0; i <= 4; i++) { const yy = P.t + (ih / 4) * i; g += `<line x1="${P.l}" x2="${W - P.r}" y1="${yy}" y2="${yy}" stroke="var(--c-line)" stroke-dasharray="3 4"/><text x="${P.l - 6}" y="${yy + 4}" text-anchor="end" font-size="10" fill="var(--c-muted)">${Math.round(max - (max / 4) * i)}</text>`; }
  let paths = '';
  for (const s of series) {
    const pts = rows.map((r, i) => `${x(i)},${y(r[s.key] || 0)}`).join(' ');
    paths += `<polyline points="${pts}" fill="none" stroke="${s.color}" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/>`;
    paths += rows.map((r, i) => `<circle cx="${x(i)}" cy="${y(r[s.key] || 0)}" r="3" fill="${s.color}"><title>${r.date}: ${r[s.key] || 0} ${s.label}</title></circle>`).join('');
  }
  const step = Math.ceil(rows.length / 7);
  const labels = rows.map((r, i) => i % step === 0 ? `<text x="${x(i)}" y="${H - 8}" text-anchor="middle" font-size="10" fill="var(--c-muted)">${r.date.slice(5)}</text>` : '').join('');
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Line chart">${g}${paths}${labels}</svg>`;
}

/* ───────────── ORDERS ───────────── */
const NEXT_STATUS = {
  placed: [['accepted', 'Accept order', 'btn-primary'], ['declined', 'Decline', 'btn-danger']],
  accepted: [['preparing', 'Start preparing', 'btn-primary'], ['cancelled', 'Cancel', 'btn-ghost']],
  preparing: [['out_for_delivery', 'Out for delivery', 'btn-primary'], ['ready_for_pickup', 'Ready for pickup', 'btn-primary'], ['completed', 'Complete', 'btn-soft']],
  out_for_delivery: [['delivered', 'Mark delivered', 'btn-primary']],
  ready_for_pickup: [['completed', 'Mark picked up', 'btn-primary']]
};
async function drawOrders(main) {
  const r = await api('/admin/orders');
  if (!r.ok) { main.innerHTML = `<div class="alert alert-error">${icon('alert')}<span>${esc(r.data.error)}</span></div>`; return; }
  const all = r.data.orders;
  const F = state.ordersFilter;
  const filters = { placed: (o) => o.status === 'placed', active: (o) => ['accepted', 'preparing', 'out_for_delivery', 'ready_for_pickup'].includes(o.status), done: (o) => ['delivered', 'completed'].includes(o.status), declined: (o) => ['cancelled', 'declined'].includes(o.status), all: () => true };
  const list = all.filter(filters[F] || filters.all);
  const count = (f) => all.filter(filters[f]).length;
  main.innerHTML = `
    ${header('Orders', 'Accept or decline new orders, then move them along the kitchen flow. Customers see each change live in Your Account.')}
    <div class="pill-filters" role="group" aria-label="Filter orders">
      ${[['placed', 'New'], ['active', 'In progress'], ['done', 'Completed'], ['declined', 'Declined'], ['all', 'All']].map(([f, l]) => `<button data-of="${f}" aria-pressed="${F === f}">${l} (${count(f)})</button>`).join('')}
    </div>
    <div id="orders-list">${list.length ? list.map(orderCard).join('') : `<div class="admin-card"><div class="empty-state"><h3>No orders here</h3><p>Nothing with this status right now.</p></div></div>`}</div>`;

  $$('[data-of]').forEach((b) => b.addEventListener('click', () => { state.ordersFilter = b.dataset.of; drawTab(); }));
  bindOrderActions(main);
}
function orderCard(o) {
  const acts = NEXT_STATUS[o.status] || [];
  const typeLabel = o.type === 'dinein' ? 'Dine-in' : o.type === 'takeaway' ? 'Takeaway' : 'Delivery';
  return `<div class="order-card" data-oid="${o.id}">
    <div class="oc-top">
      <div><span class="oc-no">${esc(o.orderNo)}</span> <span class="status-pill st-${esc(o.status)}">${esc(o.status.replace(/_/g, ' '))}</span>
        <div class="oc-meta">${esc(fmtDateTime(o.createdAt))} · ${typeLabel} · ${esc(o.user?.name || 'Guest')} · ${esc(o.phone || '')} · ${esc(o.user?.email || '')}</div></div>
      <div style="text-align:right"><b style="font-family:var(--f-display);font-size:21px">${fmtRs(o.total)}</b>
        <div class="oc-meta">${esc(o.paymentMethod)} · ${esc(o.paymentStatus)}${o.paymentRef ? ' · ' + esc(o.paymentRef) : ''}</div></div>
    </div>
    <ul>${o.items.map((i) => `<li><b>${i.qty}×</b> ${esc(i.name)} <span style="color:var(--c-muted)">— ${fmtRs(i.price * i.qty)}</span></li>`).join('')}</ul>
    ${o.address ? `<div class="oc-meta" style="margin-bottom:8px">${icon('pin')} ${esc(o.address)}</div>` : ''}
    ${o.notes ? `<div class="oc-meta" style="margin-bottom:8px">${icon('edit')} Note: ${esc(o.notes)}</div>` : ''}
    ${acts.length ? `<div class="oc-actions">${acts.map(([st, label, cls]) => `<button class="btn ${cls} btn-sm" data-oact="${st}">${esc(label)}</button>`).join('')}</div>` : `<div class="oc-meta">Closed · ${esc(o.status)}</div>`}
  </div>`;
}
function bindOrderActions(main) {
  main.querySelectorAll('[data-oact]').forEach((b) => b.addEventListener('click', async () => {
    const card = b.closest('[data-oid]'); const id = Number(card.dataset.oid); const status = b.dataset.oact;
    if (status === 'declined' || status === 'cancelled') {
      const yes = await openModal({ icon: 'alert', tone: 'warn', title: status === 'declined' ? 'Decline this order?' : 'Cancel this order?', text: 'The customer is refunded automatically and sees the new status immediately.', okText: status === 'declined' ? 'Decline & refund' : 'Cancel & refund', cancelText: 'Keep it' });
      if (!yes) return;
    }
    const r = await api(`/admin/orders/${id}/status`, { method: 'POST', body: { status } });
    if (!r.ok) { toast(r.data.error || 'Could not update', 'err'); return; }
    toast(`Order moved to “${status.replace(/_/g, ' ')}”`);
    drawTab();
  }));
}

/* ───────────── RESERVATIONS ───────────── */
async function drawReservations(main) {
  const r = await api('/admin/reservations');
  if (!r.ok) { main.innerHTML = `<div class="alert alert-error">${icon('alert')}<span>${esc(r.data.error)}</span></div>`; return; }
  const list = r.data.reservations;
  main.innerHTML = `
    ${header('Reservations', '26 of 40 tables are bookable online (65%) in 2-hour slots, 7 AM – 11 PM. Update a booking’s status as guests arrive.')}
    <div class="admin-card"><div class="a-table-wrap"><table class="a-table">
      <thead><tr><th>Res no</th><th>Guest</th><th>Date</th><th>Slot</th><th>Table</th><th>Party</th><th>Fee</th><th>Status</th><th>Change</th></tr></thead>
      <tbody>${list.length ? list.map((x) => `<tr data-rid="${x.id}">
        <td class="num">${esc(x.resNo)}</td><td>${esc(x.user?.name || '—')}<br><small style="color:var(--c-muted)">${esc(x.user?.email || '')}</small></td>
        <td>${esc(fmtDate(x.date, { weekday: 'short', day: 'numeric', month: 'short' }))}</td><td>${esc(x.slot)}</td><td><b>${esc(x.tableNo)}</b></td>
        <td>${esc(x.partySize)}</td><td>₹${esc(x.fee)}</td><td><span class="status-pill st-${esc(x.status)}">${esc(x.status.replace(/_/g, ' '))}</span></td>
        <td><select class="a-select" data-rstatus style="width:auto;padding:5px 8px;font-size:12.5px">${['confirmed', 'seated', 'completed', 'no_show', 'cancelled'].map((s) => `<option ${s === x.status ? 'selected' : ''}>${s}</option>`).join('')}</select></td>
      </tr>`).join('') : `<tr><td colspan="9" style="padding:30px;text-align:center;color:var(--c-muted)">No reservations yet.</td></tr>`}</tbody>
    </table></div></div>`;
  main.querySelectorAll('[data-rstatus]').forEach((sel) => sel.addEventListener('change', async () => {
    const id = Number(sel.closest('[data-rid]').dataset.rid);
    const r2 = await api(`/admin/reservations/${id}/status`, { method: 'POST', body: { status: sel.value } });
    toast(r2.ok ? 'Reservation updated' : (r2.data.error || 'Could not update'), r2.ok ? 'ok' : 'err');
  }));
}

/* ───────────── MENU ───────────── */
async function drawMenu(main) {
  const r = await api('/admin/menu');
  if (!r.ok) { main.innerHTML = `<div class="alert alert-error">${icon('alert')}<span>${esc(r.data.error)}</span></div>`; return; }
  const { items, categories } = r.data;
  const q = state.menuQ.toLowerCase();
  const list = q ? items.filter((i) => (i.name + ' ' + i.description).toLowerCase().includes(q)) : items;
  main.innerHTML = `
    ${header('Menu & prices', `${items.length} items across ${categories.length} categories. Edit names, descriptions, prices, categories, best-seller status and availability — changes go live immediately.`)}
    <div class="admin-card" style="display:flex;gap:10px;flex-wrap:wrap;align-items:center">
      <input class="a-input" id="menu-search" placeholder="Search items…" style="max-width:280px" value="${esc(state.menuQ)}">
      <select class="a-select" id="menu-cat-filter" style="width:auto"><option value="">All categories</option>${categories.map((c) => `<option value="${c.slug}">${esc(c.name)}</option>`).join('')}</select>
      <button class="btn btn-primary btn-sm" id="menu-new">${icon('plus')} Add item</button>
      <span style="margin-left:auto;color:var(--c-muted);font-size:13px">${list.length} shown</span>
    </div>
    <div class="admin-card"><div class="a-table-wrap"><table class="a-table">
      <thead><tr><th>Item</th><th>Category</th><th>Price ₹</th><th>Best seller</th><th>Available</th><th>Photo</th><th></th></tr></thead>
      <tbody>${list.map((it) => `<tr data-mid="${it.id}">
        <td style="min-width:230px"><b>${esc(it.name)}</b><br><small style="color:var(--c-muted)">${esc((it.description || '').slice(0, 70))}${(it.description || '').length > 70 ? '…' : ''}</small></td>
        <td><select class="a-select" data-mcat style="padding:5px 8px;font-size:12.5px">${categories.map((c) => `<option value="${c.slug}" ${c.slug === it.category ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></td>
        <td><input class="a-input price-in" data-mprice type="number" min="1" max="10000" value="${it.price}"></td>
        <td><input type="checkbox" data-mbest ${it.best_seller ? 'checked' : ''} style="width:18px;height:18px;accent-color:var(--c-primary)" aria-label="Best seller"></td>
        <td><input type="checkbox" data-mavail ${it.available ? 'checked' : ''} style="width:18px;height:18px;accent-color:var(--c-primary)" aria-label="Available"></td>
        <td><span class="status-pill ${it.image ? 'st-approved' : 'st-pending'}">${it.image ? 'photo' : 'tile'}</span></td>
        <td style="white-space:nowrap"><button class="btn btn-soft btn-sm" data-msave>${icon('check')} Save</button> <button class="btn btn-ghost btn-sm" data-medit aria-label="Edit name and description">${icon('edit')}</button></td>
      </tr>`).join('')}</tbody>
    </table></div></div>`;

  $('#menu-search').addEventListener('input', (e) => { state.menuQ = e.target.value; clearTimeout(drawMenu._t); drawMenu._t = setTimeout(() => drawTab().then(() => { const el = $('#menu-search'); if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } }), 350); });
  $('#menu-cat-filter').addEventListener('change', (e) => { const slug = e.target.value; if (!slug) return drawTab(); const rows = $$('tr[data-mid]'); rows.forEach((tr) => { const cat = tr.querySelector('[data-mcat]').value; tr.style.display = cat === slug ? '' : 'none'; }); });
  $('#menu-new').addEventListener('click', () => openNewItem(categories));

  main.querySelectorAll('[data-msave]').forEach((b) => b.addEventListener('click', async () => {
    const tr = b.closest('tr'); const id = Number(tr.dataset.mid);
    const body = { price: Number(tr.querySelector('[data-mprice]').value), bestSeller: tr.querySelector('[data-mbest]').checked, available: tr.querySelector('[data-mavail]').checked, category: tr.querySelector('[data-mcat]').value };
    const r2 = await api(`/admin/menu/${id}`, { method: 'PATCH', body });
    if (!r2.ok) { toast(r2.data.error || 'Could not save', 'err'); return; }
    toast('Saved'); b.innerHTML = `${icon('check')} Saved`; setTimeout(() => { b.innerHTML = `${icon('check')} Save`; }, 1200);
  }));
  main.querySelectorAll('[data-medit]').forEach((b) => b.addEventListener('click', () => {
    const tr = b.closest('tr'); const id = Number(tr.dataset.mid);
    const it = items.find((x) => x.id === id);
    openItemEditor(it, categories);
  }));
}

function openItemEditor(it, categories) {
  const m = document.createElement('div'); m.className = 'modal-backdrop open';
  m.innerHTML = `<div class="modal" role="dialog" aria-modal="true" style="text-align:left;width:min(520px,100%)">
    <button class="m-close" data-x aria-label="Close">${icon('close')}</button>
    <h3 style="font-size:24px">Edit item</h3>
    <div class="a-row"><label class="a-label">Name</label><input class="a-input" id="ei-name" value="${esc(it.name)}" maxlength="90"></div>
    <div class="a-row"><label class="a-label">Description</label><textarea class="a-textarea" id="ei-desc" maxlength="600">${esc(it.description || '')}</textarea></div>
    <div class="a-row"><label class="a-label">Category</label><select class="a-select" id="ei-cat">${categories.map((c) => `<option value="${c.slug}" ${c.slug === it.category ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></div>
    <div class="a-row"><label class="a-label">Price (₹)</label><input class="a-input price-in" type="number" id="ei-price" value="${it.price}" min="1" max="10000"></div>
    <div class="alert alert-error" id="ei-err" hidden></div>
    <div style="display:flex;gap:8px;justify-content:flex-end"><button class="btn btn-ghost" data-x>Cancel</button><button class="btn btn-primary" id="ei-save">${icon('check')} Save changes</button></div>
  </div>`;
  document.body.appendChild(m);
  m.addEventListener('click', (e) => { if (e.target === m || e.target.closest('[data-x]')) m.remove(); });
  $('#ei-save', m).addEventListener('click', async () => {
    const r = await api(`/admin/menu/${it.id}`, { method: 'PATCH', body: { name: $('#ei-name', m).value.trim(), description: $('#ei-desc', m).value.trim(), category: $('#ei-cat', m).value, price: Number($('#ei-price', m).value) } });
    if (!r.ok) { const el = $('#ei-err', m); el.hidden = false; el.innerHTML = `${icon('alert')}<span>${esc(r.data.error)}</span>`; return; }
    m.remove(); toast('Item updated'); drawTab();
  });
}

function openNewItem(categories) {
  const m = document.createElement('div'); m.className = 'modal-backdrop open';
  m.innerHTML = `<div class="modal" role="dialog" aria-modal="true" style="text-align:left;width:min(520px,100%)">
    <button class="m-close" data-x aria-label="Close">${icon('close')}</button>
    <h3 style="font-size:24px">Add a new item</h3>
    <div class="a-row"><label class="a-label">Name</label><input class="a-input" id="ni-name" maxlength="90"></div>
    <div class="a-row"><label class="a-label">Description</label><textarea class="a-textarea" id="ni-desc" maxlength="600"></textarea></div>
    <div class="a-row"><label class="a-label">Category</label><select class="a-select" id="ni-cat">${categories.map((c) => `<option value="${c.slug}">${esc(c.name)}</option>`).join('')}</select></div>
    <div class="a-row"><label class="a-label">Price (₹)</label><input class="a-input price-in" type="number" id="ni-price" min="1" max="10000"></div>
    <div class="alert alert-error" id="ni-err" hidden></div>
    <div style="display:flex;gap:8px;justify-content:flex-end"><button class="btn btn-ghost" data-x>Cancel</button><button class="btn btn-primary" id="ni-save">${icon('plus')} Add item</button></div>
  </div>`;
  document.body.appendChild(m);
  m.addEventListener('click', (e) => { if (e.target === m || e.target.closest('[data-x]')) m.remove(); });
  $('#ni-save', m).addEventListener('click', async () => {
    const r = await api('/admin/menu', { method: 'POST', body: { name: $('#ni-name', m).value.trim(), description: $('#ni-desc', m).value.trim(), category: $('#ni-cat', m).value, price: Number($('#ni-price', m).value) } });
    if (!r.ok) { const el = $('#ni-err', m); el.hidden = false; el.innerHTML = `${icon('alert')}<span>${esc(r.data.error)}</span>`; return; }
    m.remove(); toast('Item added — it is live now'); drawTab();
  });
}

/* ───────────── CONTENT (TEXT) ───────────── */
async function drawContent(main) {
  const r = await api('/admin/content');
  if (!r.ok) { main.innerHTML = `<div class="alert alert-error">${icon('alert')}<span>${esc(r.data.error)}</span></div>`; return; }
  state.content = r.data.site;
  const s = state.content;
  const field = (label, key, value, max = 300, big = false) => `
    <div class="a-row"><label class="a-label" for="cf-${key.replace(/\./g, '-')}">${esc(label)}</label>
    ${big ? `<textarea class="a-textarea" id="cf-${key.replace(/\./g, '-')}" data-cf="${key}" maxlength="${max}">${esc(value)}</textarea>` : `<input class="a-input" id="cf-${key.replace(/\./g, '-')}" data-cf="${key}" value="${esc(value)}" maxlength="${max}">`}</div>`;
  main.innerHTML = `
    ${header('Website text', 'Everything here is plain text (HTML is stripped). Changes appear on the public site as soon as you save.')}
    <div class="admin-grid">
      <div class="admin-card">
        <h2>Hero &amp; announcement</h2>
        <div class="a-row"><label class="checkbox"><input type="checkbox" id="cf-ann-active" ${s.announcement.active ? 'checked' : ''}> <span>Show the announcement strip on the home page</span></label></div>
        ${field('Announcement text', 'announcement.text', s.announcement.text, 200)}
        ${field('Hero kicker (small line above the headline)', 'hero.kicker', s.hero.kicker, 120)}
        ${field('Hero headline — wrap a phrase in *asterisks* to italicise it', 'hero.headline', s.hero.headline, 220)}
        ${field('Hero paragraph', 'hero.sub', s.hero.sub, 320, true)}
      </div>
      <div class="admin-card">
        <h2>About us</h2>
        ${field('Heading', 'about.heading', s.about.heading, 160)}
        ${field('Paragraph 1', 'about.body1', s.about.body1, 1600, true)}
        ${field('Paragraph 2', 'about.body2', s.about.body2, 1600, true)}
        ${field('Paragraph 3', 'about.body3', s.about.body3, 1600, true)}
      </div>
      <div class="admin-card">
        <h2>Google rating block</h2>
        <p class="sub">Only change these if the numbers on Google Maps change — they are shown as “as of” info.</p>
        <div class="form-row">
          ${field('Rating', 'google.rating', s.google.rating, 6)}
          ${field('Review count', 'google.count', s.google.count, 12)}
        </div>
        ${field('Price range line', 'google.priceRange', s.google.priceRange, 60)}
        ${field('Summary quote', 'google.summary', s.google.summary, 700, true)}
        ${field('Note (as-of date)', 'google.note', s.google.note, 200)}
      </div>
      <div class="admin-card">
        <h2>Contact details</h2>
        <div class="form-row">
          ${field('Phone (display)', 'contact.phone', s.contact.phone, 30)}
          ${field('Phone (dial)', 'contact.phoneRaw', s.contact.phoneRaw, 20)}
        </div>
        ${field('Email', 'contact.email', s.contact.email, 120)}
        ${field('Address line 1', 'contact.addressLine1', s.contact.addressLine1, 160)}
        ${field('Address line 2', 'contact.addressLine2', s.contact.addressLine2, 160)}
        ${field('Plus code', 'contact.plusCode', s.contact.plusCode, 60)}
        ${field('Google Maps link', 'contact.mapsUrl', s.contact.mapsUrl, 300)}
        <div class="a-row"><label class="a-label">Opening hours (one per line: “Days | Time”)</label>
          <textarea class="a-textarea" id="cf-hours">${esc((s.contact.hours || []).map((h) => `${h.days} | ${h.time}`).join('\n'))}</textarea></div>
      </div>
    </div>
    <div class="admin-card">
      <h2>FAQ (shown in About us)</h2>
      <p class="sub">One per line: <b>Question | Answer</b>. Remove a line to remove the FAQ.</p>
      <textarea class="a-textarea" id="cf-faqs" style="min-height:220px">${esc((s.faqs || []).map((f) => `${f.q} | ${f.a}`).join('\n'))}</textarea>
    </div>
    <div class="admin-card">
      <h2>Policies</h2>
      <p class="sub">Plain text; blank lines separate paragraphs. The first line is used as the document title.</p>
      <div class="admin-grid">
        <div><label class="a-label" for="cf-terms">Terms &amp; Conditions</label><textarea class="a-textarea" id="cf-terms" style="min-height:260px">${esc(s.policies.terms)}</textarea></div>
        <div><label class="a-label" for="cf-privacy">Privacy Policy</label><textarea class="a-textarea" id="cf-privacy" style="min-height:260px">${esc(s.policies.privacy)}</textarea></div>
        <div><label class="a-label" for="cf-refund">Refund Policy</label><textarea class="a-textarea" id="cf-refund" style="min-height:260px">${esc(s.policies.refund)}</textarea></div>
        <div><label class="a-label" for="cf-cookies">Cookie Policy</label><textarea class="a-textarea" id="cf-cookies" style="min-height:260px">${esc(s.policies.cookies)}</textarea></div>
      </div>
      <div class="a-row" style="margin-top:12px;max-width:220px"><label class="a-label" for="cf-updated">Policies “last updated”</label><input class="a-input" type="date" id="cf-updated" value="${esc(s.policies.updated)}"></div>
    </div>
    <div style="position:sticky;bottom:16px;display:flex;gap:10px;justify-content:flex-end;background:color-mix(in srgb, var(--c-bg) 85%, transparent);backdrop-filter:blur(8px);padding:12px;border-radius:14px;border:1px solid var(--c-line)">
      <button class="btn btn-ghost" id="cf-reset">Discard changes</button>
      <button class="btn btn-primary btn-lg" id="cf-save">${icon('check')} Save website text</button>
    </div>`;

  $('#cf-reset').addEventListener('click', () => drawTab());
  $('#cf-save').addEventListener('click', async (e) => {
    const patch = {};
    $$('[data-cf]').forEach((el) => { patch[el.dataset.cf] = el.value; });
    patch['announcement.active'] = $('#cf-ann-active').checked;
    const hours = $('#cf-hours').value.split('\n').map((l) => l.split('|')).filter((p) => p.length >= 2 && p[0].trim()).map((p) => ({ days: p[0].trim(), time: p.slice(1).join('|').trim() }));
    const faqs = $('#cf-faqs').value.split('\n').map((l) => { const i = l.indexOf('|'); return i > 0 ? { q: l.slice(0, i).trim(), a: l.slice(i + 1).trim() } : null; }).filter(Boolean);
    const policies = { terms: $('#cf-terms').value, privacy: $('#cf-privacy').value, refund: $('#cf-refund').value, cookies: $('#cf-cookies').value };
    const btn = e.currentTarget; busy(btn, true);
    const updEl = $('#cf-updated');
    const updated = updEl && /^\d{4}-\d{2}-\d{2}$/.test(updEl.value) ? updEl.value : undefined;
    const r2 = await api('/admin/content', { method: 'PATCH', body: { patch, policies, faqs, hours, updated } });
    busy(btn, false);
    if (!r2.ok) { toast(r2.data.error || 'Could not save', 'err'); return; }
    toast('Website text saved — live now');
  });
}

/* ───────────── DESIGN ───────────── */
const THEMES = [
  ['copper', 'Copper', ['#fbf5ea', '#c8531c', '#a52a1a', '#2f5a3a'], 'Cream, saffron, chilli red — the default'],
  ['sage', 'Sage', ['#f4f3e6', '#3c6b3f', '#a44a25', '#c9963e'], 'Leafy greens and warm gold'],
  ['ember', 'Ember', ['#f6ece3', '#a52a1a', '#cc4a1f', '#3d5c34'], 'Deep tandoor reds'],
  ['monsoon', 'Monsoon', ['#eff0e9', '#2f5a4a', '#a54a2a', '#c08a3e'], 'Cool teal-greens with terracotta']
];
async function drawDesign(main) {
  const r = await api('/admin/content');
  const s = r.ok ? r.data.site : state.content;
  if (!s) { main.innerHTML = `<div class="alert alert-error">${icon('alert')}<span>Could not load content.</span></div>`; return; }
  const current = s.theme || 'copper';
  main.innerHTML = `
    ${header('Design', 'Pick the colour theme shown to all visitors. Visitors can still switch to dark mode themselves; the theme sets the palette for both light and dark.')}
    <div class="admin-card">
      <h2>Colour theme</h2>
      <p class="sub">Changes the whole site palette — buttons, links, gradients, accents.</p>
      <div class="theme-swatches">
        ${THEMES.map(([id, name, dots, desc]) => `<button class="swatch" data-theme-id="${id}" aria-pressed="${current === id}">
          <span class="dots">${dots.map((d) => `<i style="background:${d}"></i>`).join('')}</span>
          <b>${name}</b><small>${desc}</small></button>`).join('')}
      </div>
      <div id="theme-preview" style="margin-top:16px;padding:18px;border-radius:14px;border:1px solid var(--c-line);background:var(--c-bg)">
        <span class="eyebrow">Preview</span>
        <h3 style="font-size:26px;margin:6px 0 4px">Ghee-kissed tiffins, <em style="color:var(--c-primary)">crisp dosas</em></h3>
        <p style="color:var(--c-muted);font-size:14px;margin-bottom:12px">This card previews the palette on this very page.</p>
        <button class="btn btn-primary btn-sm">Primary button</button> <button class="btn btn-ghost btn-sm">Ghost button</button>
      </div>
      <div style="display:flex;gap:10px;justify-content:flex-end;margin-top:16px"><button class="btn btn-primary" id="theme-save">${icon('check')} Use this theme site-wide</button></div>
    </div>
    <div class="admin-card">
      <h2>Photos</h2>
      <p class="sub">The 3D walkthrough is generated from the two reference photos you supplied (in <code>public/img/interior-*.png</code>). Dish photos live in <code>public/img/menu/</code>. Items without a photo automatically get a designed category tile.</p>
      <div style="display:flex;gap:12px;flex-wrap:wrap">
        <img src="img/interior-1.png" alt="Window Hall photo" style="width:220px;border-radius:12px;border:1px solid var(--c-line)">
        <img src="img/interior-2.png" alt="Central Hall photo" style="width:220px;border-radius:12px;border:1px solid var(--c-line)">
        <img src="img/logo.png" alt="Kaadhale logo" style="width:220px;border-radius:12px;border:1px solid var(--c-line);background:#fff">
      </div>
    </div>`;
  let chosen = current;
  const applyPreview = (id) => { document.documentElement.dataset.theme = id; };
  main.querySelectorAll('[data-theme-id]').forEach((b) => b.addEventListener('click', () => {
    chosen = b.dataset.themeId;
    main.querySelectorAll('[data-theme-id]').forEach((x) => x.setAttribute('aria-pressed', x === b ? 'true' : 'false'));
    applyPreview(chosen);
  }));
  $('#theme-save').addEventListener('click', async () => {
    const r2 = await api('/admin/content', { method: 'PATCH', body: { patch: { theme: chosen } } });
    if (!r2.ok) { toast(r2.data.error || 'Could not save', 'err'); return; }
    toast(`Theme “${chosen}” saved — now live for everyone`);
    store.set('kdl_site_theme', chosen);
  });
  document.documentElement.dataset.theme = current;
}

/* ───────────── REVIEWS ───────────── */
async function drawReviews(main) {
  const r = await api('/admin/reviews');
  if (!r.ok) { main.innerHTML = `<div class="alert alert-error">${icon('alert')}<span>${esc(r.data.error)}</span></div>`; return; }
  const list = r.data.reviews;
  main.innerHTML = `
    ${header('Reviews', 'Approve, hide or reply to reviews left on the website. Nothing appears publicly until you approve it. Reviews are never edited — only approved, hidden or replied to.')}
    ${list.length ? list.map((rv) => `
      <div class="admin-card" data-rev="${rv.id}">
        <div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:6px">
          <div><b>${esc(rv.author_name)}</b> <span style="color:var(--c-gold);letter-spacing:2px">${stars(rv.rating)}</span>
            <span class="status-pill st-${esc(rv.status)}">${esc(rv.status)}</span>
            ${rv.source === 'sample' ? '<span class="status-pill st-pending">sample data</span>' : ''}
            <div class="sub" style="margin:2px 0 0">${esc(fmtDateTime(rv.created_at))} · ${esc(rv.email || 'guest')}</div></div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:flex-start">
            ${rv.status !== 'approved' ? `<button class="btn btn-primary btn-sm" data-rvact="approved">${icon('check')} Approve</button>` : ''}
            ${rv.status !== 'hidden' ? `<button class="btn btn-ghost btn-sm" data-rvact="hidden">Hide</button>` : ''}
            ${rv.status !== 'pending' ? `<button class="btn btn-ghost btn-sm" data-rvact="pending">Back to pending</button>` : ''}
          </div>
        </div>
        ${rv.title ? `<h3 style="font-family:var(--f-body);font-size:15px;font-weight:600;margin:6px 0 2px">${esc(rv.title)}</h3>` : ''}
        <p style="font-size:14px;color:var(--c-ink-2)">${esc(rv.body)}</p>
        ${rv.admin_reply ? `<div class="rev-reply" style="margin-top:8px"><b>Your reply:</b> ${esc(rv.admin_reply)}</div>` : ''}
        <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap">
          <input class="a-input" data-rvreply placeholder="Reply publicly as Kaadhale…" style="flex:1;min-width:220px" value="${esc(rv.admin_reply || '')}" maxlength="500">
          <button class="btn btn-soft btn-sm" data-rvsave>${icon('mail')} Save reply</button>
        </div>
      </div>`).join('') : `<div class="admin-card"><div class="empty-state"><h3>No reviews yet</h3><p>Reviews left on the website will appear here for moderation.</p></div></div>`}`;
  $$('[data-rvact]', main).forEach((b) => b.addEventListener('click', async () => {
    const id = Number(b.closest('[data-rev]').dataset.rev);
    const r2 = await api(`/admin/reviews/${id}/status`, { method: 'POST', body: { status: b.dataset.rvact } });
    toast(r2.ok ? `Review ${b.dataset.rvact}` : (r2.data.error || 'Failed'), r2.ok ? 'ok' : 'err');
    drawTab();
  }));
  $$('[data-rvsave]', main).forEach((b) => b.addEventListener('click', async () => {
    const card = b.closest('[data-rev]'); const id = Number(card.dataset.rev);
    const r2 = await api(`/admin/reviews/${id}/reply`, { method: 'POST', body: { reply: card.querySelector('[data-rvreply]').value.trim() } });
    toast(r2.ok ? 'Reply saved' : (r2.data.error || 'Failed'), r2.ok ? 'ok' : 'err');
  }));
}

/* ───────────── MESSAGES ───────────── */
async function drawMessages(main) {
  const r = await api('/admin/messages');
  if (!r.ok) { main.innerHTML = `<div class="alert alert-error">${icon('alert')}<span>${esc(r.data.error)}</span></div>`; return; }
  const list = r.data.messages;
  main.innerHTML = `
    ${header('Messages', 'Enquiries sent through the contact form on the website.')}
    ${list.length ? list.map((m) => `
      <div class="admin-card" data-msg="${m.id}">
        <div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap">
          <div><b>${esc(m.subject)}</b> <span class="status-pill st-${esc(m.status)}">${esc(m.status)}</span>
            <div class="sub" style="margin:2px 0 0">${esc(m.name)} · <a class="link" href="mailto:${esc(m.email)}">${esc(m.email)}</a>${m.phone ? ' · ' + esc(m.phone) : ''} · ${esc(fmtDateTime(m.created_at))}</div></div>
          <div style="display:flex;gap:6px">
            <select class="a-select" data-mstatus style="width:auto;padding:5px 8px;font-size:12.5px">${['new', 'read', 'replied', 'archived'].map((s) => `<option ${s === m.status ? 'selected' : ''}>${s}</option>`).join('')}</select>
            <a class="btn btn-soft btn-sm" href="mailto:${esc(m.email)}?subject=${encodeURIComponent('Re: ' + m.subject)}">${icon('mail')} Reply</a>
          </div>
        </div>
        <p style="font-size:14px;color:var(--c-ink-2);margin-top:8px;white-space:pre-wrap">${esc(m.body)}</p>
      </div>`).join('') : `<div class="admin-card"><div class="empty-state"><h3>No messages yet</h3><p>Messages sent through Contact us land here.</p></div></div>`}`;
  $$('[data-mstatus]', main).forEach((sel) => sel.addEventListener('change', async () => {
    const id = Number(sel.closest('[data-msg]').dataset.msg);
    const r2 = await api(`/admin/messages/${id}/status`, { method: 'POST', body: { status: sel.value } });
    toast(r2.ok ? 'Updated' : (r2.data.error || 'Failed'), r2.ok ? 'ok' : 'err');
    refreshCounts();
  }));
}

/* ───────────── CUSTOMERS ───────────── */
async function drawCustomers(main) {
  const r = await api('/admin/customers');
  if (!r.ok) { main.innerHTML = `<div class="alert alert-error">${icon('alert')}<span>${esc(r.data.error)}</span></div>`; return; }
  const list = r.data.customers;
  main.innerHTML = `
    ${header('Customers', `${list.length} registered customers. Personal data is shown only as needed to serve orders and reservations (DPDP Act data-minimisation).`)}
    <div class="admin-card"><div class="a-table-wrap"><table class="a-table">
      <thead><tr><th>Name</th><th>Email</th><th>Phone</th><th>Verified</th><th>Orders</th><th>Spent</th><th>Joined</th></tr></thead>
      <tbody>${list.length ? list.map((c) => `<tr>
        <td><b>${esc(c.name)}</b></td><td>${esc(c.email)}</td><td>${esc(c.phone || '—')}</td>
        <td>${c.email_verified ? '<span class="status-pill st-approved">yes</span>' : '<span class="status-pill st-pending">no</span>'}</td>
        <td>${c.orders}</td><td class="num">${fmtRs(c.spent)}</td><td>${esc(fmtDate(c.created_at))}</td>
      </tr>`).join('') : `<tr><td colspan="7" style="padding:28px;text-align:center;color:var(--c-muted)">No customers yet.</td></tr>`}</tbody>
    </table></div></div>`;
}

/* ───────────── ANALYTICS ───────────── */
async function drawAnalytics(main) {
  const days = state.analyticsDays;
  const r = await api(`/admin/analytics?days=${days}`);
  if (!r.ok) { main.innerHTML = `<div class="alert alert-error">${icon('alert')}<span>${esc(r.data.error)}</span></div>`; return; }
  const a = r.data;
  const totals = a.daily.reduce((s, d) => ({ pv: s.pv + d.pv, uv: s.uv + d.uv, orders: s.orders + d.orders, reserves: s.reserves + d.reserves, carts: s.carts + d.carts }), { pv: 0, uv: 0, orders: 0, reserves: 0, carts: 0 });
  const maxH = (arr) => Math.max(1, ...arr.map((x) => x.n));
  main.innerHTML = `
    ${header('Analytics', 'First-party, cookie-consented analytics: no IP addresses, no third-party trackers, no advertising IDs.')}
    <div class="pill-filters" role="group" aria-label="Time range">
      ${[7, 14, 30, 90].map((d) => `<button data-days="${d}" aria-pressed="${days === d}">Last ${d} days</button>`).join('')}
    </div>
    <div class="kpis">
      <div class="kpi">${icon('eye')}<b>${totals.pv.toLocaleString('en-IN')}</b><span>page views</span></div>
      <div class="kpi">${icon('users')}<b>${totals.uv.toLocaleString('en-IN')}</b><span>unique visitors</span></div>
      <div class="kpi">${icon('cart')}<b>${totals.carts}</b><span>visitors who added to cart</span></div>
      <div class="kpi">${icon('bag')}<b>${totals.orders}</b><span>orders placed</span></div>
      <div class="kpi">${icon('reserve')}<b>${totals.reserves}</b><span>tables reserved</span></div>
    </div>
    <div class="admin-card">
      <h2>Traffic &amp; conversions</h2>
      <p class="sub">Daily page views against orders and reservations in the selected period.</p>
      <div class="chart-wrap">${LineChart(a.daily, [{ key: 'pv', label: 'Page views', color: 'var(--c-primary)' }, { key: 'orders', label: 'Orders', color: 'var(--c-green)' }, { key: 'reserves', label: 'Reservations', color: 'var(--c-gold)' }])}</div>
      <div class="chart-legend"><span><i style="background:var(--c-primary)"></i>Page views</span><span><i style="background:var(--c-green)"></i>Orders</span><span><i style="background:var(--c-gold)"></i>Reservations</span></div>
    </div>
    <div class="admin-grid">
      <div class="admin-card">
        <h2>Most-viewed sections</h2>
        ${a.sections.length ? a.sections.map((s) => `<div class="hbar"><span>${esc(s.section)}</span><span class="track"><i style="width:${Math.round(s.n / maxH(a.sections) * 100)}%"></i></span><b style="text-align:right">${s.n}</b></div>`).join('') : '<p class="sub">No section events yet.</p>'}
      </div>
      <div class="admin-card">
        <h2>Where visitors come from</h2>
        ${a.sources.length ? a.sources.map((s) => `<div class="hbar"><span>${esc(s.src)}</span><span class="track"><i style="width:${Math.round(s.visitors / maxH(a.sources.map((x) => ({ n: x.visitors }))) * 100)}%"></i></span><b style="text-align:right">${s.visitors}</b></div>`).join('') : '<p class="sub">No visits recorded yet.</p>'}
      </div>
      <div class="admin-card">
        <h2>UTM campaigns</h2>
        ${a.campaigns.length ? `<table class="a-table"><thead><tr><th>Campaign</th><th>Source / medium</th><th>Visitors</th></tr></thead><tbody>${a.campaigns.map((c) => `<tr><td><b>${esc(c.utm_campaign)}</b></td><td>${esc(c.utm_source || '—')} / ${esc(c.utm_medium || '—')}</td><td class="num">${c.visitors}</td></tr>`).join('')}</tbody></table>` : '<p class="sub">No UTM-tagged visits yet. Add e.g. <code>?utm_source=instagram&amp;utm_medium=social&amp;utm_campaign=winter-dosa-trail</code> to a link to start tracking.</p>'}
      </div>
      <div class="admin-card">
        <h2>Event types</h2>
        ${a.evTypes.length ? a.evTypes.map((e) => `<div class="hbar"><span>${esc(e.type)}</span><span class="track"><i style="width:${Math.round(e.n / maxH(a.evTypes) * 100)}%"></i></span><b style="text-align:right">${e.n}</b></div>`).join('') : '<p class="sub">No events yet.</p>'}
      </div>
    </div>`;
  $$('[data-days]', main).forEach((b) => b.addEventListener('click', () => { state.analyticsDays = Number(b.dataset.days); drawTab(); }));
}

/* ───────────── AUDIT ───────────── */
async function drawAudit(main) {
  const r = await api('/admin/audit');
  if (!r.ok) { main.innerHTML = `<div class="alert alert-error">${icon('alert')}<span>${esc(r.data.error)}</span></div>`; return; }
  main.innerHTML = `
    ${header('Audit log', 'The last 100 admin and security-relevant actions, newest first.')}
    <div class="admin-card"><div class="a-table-wrap"><table class="a-table">
      <thead><tr><th>When</th><th>Actor</th><th>Action</th><th>Detail</th></tr></thead>
      <tbody>${r.data.log.map((l) => `<tr><td style="white-space:nowrap">${esc(fmtDateTime(l.ts))}</td><td>${esc(l.actor || '—')}</td><td><b>${esc(l.action)}</b></td><td><code style="font-size:11.5px;color:var(--c-muted)">${esc((l.detail || '').slice(0, 160))}</code></td></tr>`).join('')}</tbody>
    </table></div></div>`;
}

/* ───────────── SECURITY NOTES ───────────── */
function drawSecurity(main) {
  main.innerHTML = `
    ${header('Security notes', 'What is protected and how. Your admin account can edit content and business data — it can never see code files, the database file or environment variables from this panel.')}
    <div class="admin-grid">
      <div class="admin-card">
        <h2>Built-in protections</h2>
        <ul style="font-size:14px;color:var(--c-ink-2);line-height:1.9">
          <li>${icon('check')} Passwords hashed with bcrypt (12 rounds) — never stored or logged in plain text</li>
          <li>${icon('check')} Sessions: random 256-bit tokens, stored hashed, HttpOnly + SameSite cookies</li>
          <li>${icon('check')} CSRF: double-submit token + Origin check on every state-changing request</li>
          <li>${icon('check')} Rate limits: login 10/15 min, signup 8/hr, API 600/10 min per IP</li>
          <li>${icon('check')} Account lockout after 6 failed logins (15 minutes)</li>
          <li>${icon('check')} All input sanitised server-side (HTML stripped); output rendered as text, never as HTML</li>
          <li>${icon('check')} Prices recalculated on the server — tampered cart prices are ignored</li>
          <li>${icon('check')} Admin API guarded by role check on every route; admin routes are not linked from public pages</li>
          <li>${icon('check')} Strict Content-Security-Policy, X-Frame-Options, nosniff, Referrer-Policy, Permissions-Policy</li>
          <li>${icon('check')} Email verification required before reserving or ordering</li>
          <li>${icon('check')} No secrets in client code: API keys live in <code>.env</code> on the server only</li>
        </ul>
      </div>
      <div class="admin-card">
        <h2>Notes for the owner</h2>
        <ul style="font-size:14px;color:var(--c-ink-2);line-height:1.9">
          <li>${icon('alert')} <b>Payments are in demo mode.</b> Card/UPI details are validated but no real money moves. To go live, connect a payment provider (Razorpay etc.) in <code>server/payments.js</code> and add its keys to <code>.env</code>.</li>
          <li>${icon('alert')} <b>Emails are logged, not sent.</b> Until an SMTP provider is configured, verification links are written to <code>data/outbox.log</code> and shown on screen (demo mode).</li>
          <li>${icon('alert')} Change the admin password after first sign-in (Your account page on the main site), and keep <code>ADMIN_EMAIL</code>/<code>ADMIN_PASSWORD</code> out of any shared files.</li>
          <li>${icon('alert')} Serve the site over HTTPS in production and set <code>COOKIE_SECURE=1</code>.</li>
          <li>${icon('alert')} The admin panel can change business content only — it has no endpoint that reads source code, the database file, or environment variables.</li>
        </ul>
      </div>
    </div>`;
}

boot();
