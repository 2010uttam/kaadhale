/* ==========================================================================
   KAADHALE — main app: rail navigation, slides, all customer-facing sections
   ========================================================================== */
import { api, store, cart, track, escapeHtml as esc, fmtRs, fmtDate, fmtDateTime, debounce } from './api.js';
import { icon, stars } from './icons.js';
import { toast, openModal, showError, clearErrors, formAlert, busy, bindPasswordToggles, passwordStrength, copyText, observeReveals } from './ui.js';
import { playIntro, shatterTo } from './intro.js';

/* ── state ── */
const state = {
  site: null,
  menu: { categories: [], items: [] },
  reviews: { reviews: [], summary: { count: 0, average: null, dist: [0, 0, 0, 0, 0] } },
  user: null,
  slide: 'home',
  tour: null, tourStarted: false,
  reserve: { date: '', slot: '', party: 2, slots: [], result: null },
  checkout: { type: 'delivery', pay: 'upi' },
  adminMode: false,
  booted: false
};
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

/* ── navigation model ── */
const NAV = [
  { id: 'home', label: 'Home', icon: 'home', title: 'Home' },
  { id: 'menu', label: 'Menu', icon: 'menu', title: 'Menu' },
  { id: 'best', label: 'Best Sellers', icon: 'star', title: 'Best Sellers' },
  { id: 'reserve', label: 'Reserve a table', icon: 'reserve', title: 'Reserve a table' },
  { id: 'cart', label: 'Your cart', icon: 'cart', title: 'Your cart' },
  { id: 'account', label: 'Your account', icon: 'user', title: 'Your account' },
  { id: 'reviews', label: 'Reviews', icon: 'reviews', title: 'Reviews' },
  { id: 'about', label: 'About us', icon: 'info', title: 'About us' },
  { id: 'contact', label: 'Contact us', icon: 'phone', title: 'Contact us' },
  { id: 'legal', label: 'Terms & policies', icon: 'legal', title: 'Terms, privacy & refunds' }
];

const CSS = { created: false };
function ensureCss(href) {
  if ($$('link[rel="stylesheet"]').some((l) => l.getAttribute('href') === href)) return;
  const l = document.createElement('link');
  l.rel = 'stylesheet'; l.href = href;
  document.head.appendChild(l);
}

/* ═══════════════════════════ boot ═══════════════════════════ */
async function boot() {
  ensureCss('css/fonts.css');
  ensureCss('css/styles.css');
  applyStoredTheme();

  const [contentRes, menuRes, reviewsRes, meRes] = await Promise.all([
    api('/content'), api('/menu'), api('/reviews'), api('/auth/me')
  ]);
  if (contentRes.ok) state.site = contentRes.data.site;
  if (menuRes.ok) state.menu = menuRes.data;
  if (reviewsRes.ok) state.reviews = reviewsRes.data;
  if (meRes.ok) state.user = meRes.data.user;

  buildShell();
  renderChrome();
  renderAll();
  bindGlobal();
  observeReveals();

  // open the requested slide straight away — the intro overlay sits on top,
  // so the destination is already rendered behind the falling glass
  const initial = (location.hash || '#home').slice(1) || 'home';
  showSlide(NAV.some((n) => n.id === initial) ? initial : 'home', { push: false });
  playIntro(state.site, { initial: NAV.some((n) => n.id === initial) ? initial : 'home' })
    .then(() => { state.booted = true; if (state.slide === 'home') replayHeroIntro(); });
  if ('requestIdleCallback' in window) requestIdleCallback(() => initTourLazy());
  else setTimeout(initTourLazy, 1200);
}

function applyStoredTheme() {
  const site = store.get('kdl_site_theme', null);
  const mode = store.get('kdl_mode', null) || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  document.documentElement.dataset.mode = mode;
  if (site) document.documentElement.dataset.theme = site;
}

/* ═══════════════════════════ shell ═══════════════════════════ */
function buildShell() {
  const app = $('#app');
  app.innerHTML = `
    <a class="skip-link" href="#deck">Skip to content</a>
    <div class="scroll-progress" aria-hidden="true"></div>
    <div class="shell">
      <aside class="rail" aria-label="Primary">
        <button class="rail-logo" data-slide="home" aria-label="Kaadhale — go to home">
          <img src="img/logo.png" alt="" width="34" height="14">
        </button>
        <nav class="rail-nav" id="rail-nav" aria-label="Sections"></nav>
        <div class="rail-bottom" id="rail-bottom"></div>
      </aside>
      <header class="topbar">
        <div class="top-left">
          <button class="menu-btn" id="menu-btn" aria-label="Open navigation" aria-expanded="false">${icon('list')}</button>
          <div class="top-brand"><b>KAADHALE</b><span>Pure Vegetarian · Secunderabad</span></div>
        </div>
        <button class="top-logo" data-slide="home" aria-label="KAADHALE — home">
          <img src="img/logo.png" alt="KAADHALE — Pure Vegetarian · Secunderabad" width="112" height="47">
        </button>
        <div class="top-right">
          <button class="veg-badge" id="veg-badge" title="100% pure vegetarian kitchen" aria-label="Pure vegetarian restaurant">
            <span>Pure Veg</span>
          </button>
          <button class="icon-btn" id="search-open" aria-label="Search the site" title="Search (Ctrl+K)">${icon('search')}</button>
          <button class="icon-btn" id="theme-toggle" aria-label="Toggle dark mode" title="Dark mode">${icon('moon')}</button>
          <button class="icon-btn" id="account-btn" aria-label="Your account" title="Your account">${icon('user')}</button>
        </div>
      </header>
      <div class="nav-scrim" id="nav-scrim"></div>
      <main class="deck" id="deck" tabindex="-1"></main>
    </div>
    <div class="fab-stack">
      <button class="fab fab-top" id="fab-top" aria-label="Back to top" title="Back to top">${icon('arrowUp')}</button>
      <div style="position:relative">
        <div class="contact-pop" id="contact-pop" role="dialog" aria-label="Quick contact">
          <h4>Talk to us</h4>
          <a href="tel:${esc(state.site?.contact?.phoneRaw || '')}">${icon('phone')}<span>${esc(state.site?.contact?.phone || '')}</span></a>
          <a href="#contact" data-slide="contact">${icon('mail')}<span>Contact form</span></a>
          <a href="#reserve" data-slide="reserve">${icon('reserve')}<span>Reserve a table</span></a>
          <a href="#legal" data-slide="legal" data-tab="cookies">${icon('shield')}<span>Cookie settings</span></a>
        </div>
        <button class="fab contact" id="fab-contact" aria-label="Quick contact" aria-expanded="false">${icon('phone')}</button>
      </div>
    </div>
    <div class="cookie-banner" id="cookie-banner" role="region" aria-label="Cookie consent">
      <p><b>Cookies.</b> We keep things minimal: a strictly-necessary cookie keeps you signed in. With your permission we also count (anonymously) which pages are visited. No ads, no third-party trackers. Read our <a class="link" href="#legal" data-slide="legal" data-tab="cookies">Cookie Policy</a>.</p>
      <div class="cb-actions">
        <button class="btn btn-ghost btn-sm" id="cookie-essential">Essential only</button>
        <button class="btn btn-primary btn-sm" id="cookie-all">Accept all</button>
      </div>
    </div>
    <div class="search-overlay" id="search-overlay" role="dialog" aria-modal="true" aria-label="Search">
      <div class="search-panel">
        <div class="sp-input">
          ${icon('search')}
          <input type="search" id="search-input" placeholder="Search dishes, sections, policies…" autocomplete="off" aria-label="Search">
          <kbd>Esc</kbd>
        </div>
        <div class="search-results" id="search-results"></div>
      </div>
    </div>`;
  $('#deck').innerHTML = SLIDES.map(slideShell).join('');
}

const slideShell = (n) => `<section class="slide" id="slide-${n.id}" data-slide="${n.id}" aria-label="${n.title}"><div class="slide-inner"></div></section>`;

const SLIDES = [
  { id: 'home' }, { id: 'menu' }, { id: 'best' }, { id: 'reserve' }, { id: 'cart' },
  { id: 'account' }, { id: 'reviews' }, { id: 'about' }, { id: 'contact' }, { id: 'legal' }
];

function renderChrome() {
  // rail navigation
  $('#rail-nav').innerHTML = NAV.map((n) => `
    <button class="rail-btn" data-slide="${n.id}" aria-label="${n.label}" ${n.id === 'cart' ? 'data-cart-btn' : ''}>
      ${icon(n.icon)}<span class="tip">${n.label}</span>
      ${n.id === 'cart' ? '<span class="rail-badge" data-cart-badge hidden>0</span>' : ''}
    </button>`).join('');
  $('#rail-bottom').innerHTML = `
    <button class="rail-btn" id="rail-admin" aria-label="Admin panel">
      ${icon('shield')}<span class="tip">Admin</span>
    </button>
    <button class="rail-btn" id="rail-print" aria-label="Print this page">
      ${icon('print')}<span class="tip">Print</span>
    </button>`;

  // account button + cart badge in topbar
  const acct = $('#account-btn');
  acct.innerHTML = icon(state.user ? 'user' : 'user') + (state.user ? '' : '<span class="rail-badge" hidden></span>');

  // theme toggle icon
  $('#theme-toggle').innerHTML = document.documentElement.dataset.mode === 'dark' ? icon('sun') : icon('moon');

  // footer inside each slide is appended at render; update cart count
  updateCartBadge();
}

/* ═══════════════════════════ navigation ═══════════════════════════ */
function showSlide(id, { push = true } = {}) {
  if (!NAV.some((n) => n.id === id)) id = 'home';
  const alreadyHere = state.slide === id && $$('.slide.active').length === 1;
  state.slide = id;
  $$('.slide').forEach((s) => {
    const on = s.dataset.slide === id;
    s.classList.toggle('active', on);
    s.classList.toggle('leaving-left', false);
    if (on) { s.scrollTop = 0; }
  });
  $$('.rail-btn[data-slide]').forEach((b) => b.setAttribute('aria-current', b.dataset.slide === id ? 'true' : 'false'));
  document.body.classList.remove('menu-open');
  $('#menu-btn')?.setAttribute('aria-expanded', 'false');
  if (push && location.hash !== '#' + id) history.pushState({ slide: id }, '', '#' + id);
  document.title = `${NAV.find((n) => n.id === id)?.title || 'Home'} · KAADHALE — Pure Vegetarian, Secunderabad`;
  if (!alreadyHere) {
    track('pageview', { page: '#/' + id });
    onSlideEnter(id);
  }
  observeReveals($('#slide-' + id));
}

/* replay the Kaadhale intro lockup's entrance each time the landing appears */
function replayHeroIntro() {
  const st = $('#hero-intro');
  if (!st) return;
  // reduced motion: the settled lockup is the default state — no replay needed
  try { if (matchMedia('(prefers-reduced-motion: reduce)').matches) return; } catch (_) { /* */ }
  st.classList.remove('anim');
  void st.offsetWidth;
  st.classList.add('anim');
}

function onSlideEnter(id) {
  if (id === 'home' && state.booted && !document.getElementById('intro-root')) replayHeroIntro();
  if (id === 'home' && state.tourStarted && state.tour) state.tour.start();
  else if (state.tour && id !== 'home') state.tour.stop();
  if (id === 'cart') renderCart();
  if (id === 'account') renderAccount();
  if (id === 'reserve') renderReserve();
  if (id === 'reviews') renderReviews();
}

/* ═══════════════════════════ 3D tour (lazy) ═══════════════════════════ */
async function initTourLazy() {
  if (state.tour || state.tourLoading) return;
  const stage = $('#tour-stage');
  if (!stage) return;
  state.tourLoading = true;
  try {
    const mod = await import('./tour.js');
    const tour = new mod.RestaurantTour(stage, {});
    state.tour = tour;
    // the scene renders one welcome frame; walking starts when the visitor clicks the overlay
    tour.start();
    tour.stop();
    tour.renderOnce && tour.renderOnce();
    state.tourStarted = false;
  } catch (err) {
    console.warn('3D tour unavailable:', err);
    const st = $('#tour-stage');
    if (st) st.innerHTML = fallbackTour(st);
  } finally { state.tourLoading = false; }
}

function fallbackTour(el) {
  return `<div style="position:absolute;inset:0;display:grid;place-items:center;text-align:center;color:#fff;padding:24px;background:linear-gradient(160deg,#2a1508,#0f0803)">
    <div><h3 style="font-size:30px">The 3D walkthrough needs WebGL</h3>
    <p style="margin:8px 0 16px;color:rgba(255,255,255,.75)">Your browser or device has 3D graphics turned off. Here is the room in photos instead:</p>
    <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap">
      <img src="img/interior-1.png" alt="Kaadhale window hall interior" style="width:220px;border-radius:12px">
      <img src="img/interior-2.png" alt="Kaadhale central hall interior" style="width:220px;border-radius:12px">
    </div></div></div>`;
}

function startTour() {
  const stage = $('#tour-stage');
  if (!stage) return;
  if (state.tour) { stage.querySelector('.tour-overlay')?.classList.add('hidden'); state.tour.start(); state.tourStarted = true; track('section', { section: 'tour3d' }); return; }
  initTourLazy().then(() => { if (state.tour) { stage.querySelector('.tour-overlay')?.classList.add('hidden'); state.tour.start(); state.tourStarted = true; } });
}

/* ═══════════════════════════ renderers ═══════════════════════════ */
function renderAll() {
  renderHome();
  renderMenu();
  renderBest();
  renderReserve();
  renderCart();
  renderAccount();
  renderReviews();
  renderAbout();
  renderContact();
  renderLegal();
}

const footerHTML = () => `
  <footer class="page-foot">
    <span>© ${new Date().getFullYear()} Kaadhale · Pure Vegetarian · 1-1-8 Sarojini Devi Rd, Secunderabad 500003 · <a href="tel:${esc(state.site?.contact?.phoneRaw || '')}">${esc(state.site?.contact?.phone || '')}</a></span>
    <span class="foot-links">
      <a href="#legal" data-slide="legal" data-tab="terms">Terms</a>
      <a href="#legal" data-slide="legal" data-tab="privacy">Privacy</a>
      <a href="#legal" data-slide="legal" data-tab="refund">Refunds</a>
      <a href="#legal" data-slide="legal" data-tab="cookies">Cookies</a>
      <button class="link" data-cookie-reset type="button">Cookie settings</button>
    </span>
  </footer>`;

/* ───────────── HOME ───────────── */
function renderHome() {
  const s = state.site; if (!s) return;
  const el = $('#slide-home .slide-inner');
  const g = s.google;
  const brand = s.brand || {};
  el.innerHTML = `
    ${s.announcement?.active ? `<div class="alert alert-info" style="margin-bottom:18px">${icon('sparkle')}<span>${esc(s.announcement.text)}</span></div>` : ''}
    <div class="hero">
      <div class="hero-copy">
        <span class="eyebrow">${esc(s.hero.kicker)}</span>
        <h1>${highlight(s.hero.headline)}</h1>
        <p class="sub">${esc(s.hero.sub)}</p>
        <div class="hero-cta">
          <button class="btn btn-primary btn-lg" data-slide="menu">${icon('menu')} Explore Menu</button>
          <button class="btn btn-ghost btn-lg" data-slide="reserve">${icon('reserve')} Reserve a table</button>
        </div>
        <div class="hero-meta">
          <div class="hero-stat"><b>${esc(g.rating)} <span class="stars" aria-hidden="true">★</span></b><span>${esc(g.count)} Google reviews</span></div>
          <div class="hero-stat"><b>${esc(g.priceRange.split(' ')[0])}</b><span>per person</span></div>
          <div class="hero-stat"><b>7 AM – 11 PM</b><span>open every day</span></div>
          <div class="hero-stat"><b>100% Veg</b><span>pure vegetarian kitchen</span></div>
        </div>
      </div>
      <div class="hero-visual">
        <div class="hero-intro" id="hero-intro">
          <div class="hi-glow" aria-hidden="true"></div>
          <div class="hi-inner">
            <div class="hi-logo"><img src="img/logo.png" alt="KAADHALE — Pure Vegetarian · Secunderabad" width="330" height="138"></div>
            <div class="hi-telugu" lang="te">${esc(brand.telugu || 'కాధాలే')}</div>
            <div class="hi-tag">${esc(brand.tagline || 'Pure Vegetarian · Secunderabad')}</div>
            <div class="hi-rule" aria-hidden="true"></div>
            <div class="hi-veg">100% Pure Veg</div>
          </div>
        </div>
      </div>
    </div>

    <div class="divider-dot">Now walk through the restaurant</div>

    <div class="tour-wrap" id="tour-anchor">
      <div class="tour-stage" id="tour-stage">
        <div class="tour-overlay" id="tour-overlay" role="button" tabindex="0" aria-label="Start the 3D walkthrough">
          <div>
            <div class="play">${icon('play')}</div>
            <h3>Step inside Kaadhale — in 3D</h3>
            <p>Walk the two halls, peek at the kitchen pass and the palm mural.<br>Use W A S D or the arrow keys · drag to look around</p>
          </div>
        </div>
        <div class="tour-hud">
          <button class="tour-pill" data-tour-view="entrance">${icon('pin')} Entrance</button>
          <button class="tour-pill" data-tour-view="central">${icon('walk')} Central Hall</button>
          <button class="tour-pill" data-tour-view="window">${icon('layers')} Window Hall</button>
          <button class="tour-pill" data-tour-view="pass">${icon('spoon')} Kitchen Pass</button>
          <button class="tour-pill" data-tour-view="mural">${icon('leaf')} Palm Mural</button>
        </div>
        <div class="tour-keys"><span><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> walk</span><span><kbd>drag</kbd> look around</span><span><kbd>double-click</kbd> lock mouse</span><span><kbd>shift</kbd> hurry</span></div>
      </div>
      <aside class="tour-side">
        <div class="tour-panel">
          <h4>Jump to a spot</h4>
          <div class="tour-list">
            ${['entrance', 'central', 'window', 'pass', 'mural'].map((id, i) => `
              <button class="tour-jump" data-tour-view="${id}"><span class="n">${i + 1}</span><span>${['Entrance', 'Central Hall', 'Window Hall', 'Kitchen Pass', 'Palm Mural'][i]}<small>${['The door & KAADHALE board', 'Long rows of 2-tops & columns', 'Banquettes, glass & pink neon', 'Counter, menu board & tiffin board', 'The sunlit palm wall'][i]}</small></span></button>`).join('')}
          </div>
        </div>
      </aside>
    </div>

    <div class="divider-dot">Why people come back</div>
    <div class="stat-row">
      <div class="stat-card reveal"><b>150</b><span>dishes on the menu</span></div>
      <div class="stat-card reveal"><b>26</b><span>tables you can reserve online</span></div>
      <div class="stat-card reveal"><b>${esc(g.rating)}★</b><span>from ${esc(g.count)} Google reviews</span></div>
      <div class="stat-card reveal"><b>7 AM</b><span>breakfast from, every day</span></div>
    </div>

    <div class="divider-dot">Today from the kitchen</div>
    <div class="best-strip" style="grid-template-columns:repeat(5,1fr)">
      ${state.menu.items.filter((i) => i.best_seller).slice(0, 5).map((it, i) => bestCard(it, i + 1)).join('')}
    </div>
    <div style="text-align:center;margin-top:20px">
      <button class="btn btn-soft" data-slide="best">${icon('star')} See all ten best sellers</button>
    </div>
    ${footerHTML()}`;

  $('#tour-overlay')?.addEventListener('click', startTour);
  $('#tour-overlay')?.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); startTour(); } });
  el.querySelectorAll('[data-tour-view]').forEach((b) => b.addEventListener('click', () => {
    if (!state.tour) { initTourLazy().then(() => state.tour?.goTo(b.dataset.tourView)); return; }
    state.tour.goTo(b.dataset.tourView);
    el.querySelectorAll('.tour-jump').forEach((j) => j.classList.toggle('here', j.dataset.tourView === b.dataset.tourView));
  }));
}

const highlight = (text) => esc(text).replace(/\*([^*]+)\*/g, '<em>$1</em>');

/* ───────────── MENU ───────────── */
const menuState = { cat: '', q: '' };
function renderMenu() {
  const el = $('#slide-menu .slide-inner');
  const { categories, items } = state.menu;
  el.innerHTML = `
    <div class="sec-head">
      <div><span class="eyebrow">The full menu · ${items.length} dishes</span><h2>Everything from <em>the tawa</em>, the pot & the tandoor</h2></div>
      <button class="btn btn-ghost btn-sm" id="menu-print">${icon('print')} Print menu</button>
    </div>
    <div class="menu-tools">
      <div class="search-box">${icon('search')}<input type="search" id="menu-q" placeholder="Search the menu — try “dosa”, “millet”, “coffee”…" aria-label="Search the menu" value="${esc(menuState.q)}"></div>
      <div class="cat-pills" role="group" aria-label="Menu categories">
        <button class="cat-pill" data-cat="" aria-pressed="${menuState.cat === ''}">All <span class="n">${items.length}</span></button>
        ${categories.filter((c) => c.count > 0).map((c) => `<button class="cat-pill" data-cat="${c.slug}" aria-pressed="${menuState.cat === c.slug}">${esc(c.name)} <span class="n">${c.count}</span></button>`).join('')}
      </div>
    </div>
    <div id="menu-note"></div>
    <div class="menu-grid" id="menu-grid"></div>
    ${footerHTML()}`;
  $('#menu-q').addEventListener('input', debounce((e) => { menuState.q = e.target.value.trim(); drawMenuGrid(); }, 180));
  el.querySelectorAll('.cat-pill').forEach((p) => p.addEventListener('click', () => {
    menuState.cat = p.dataset.cat;
    el.querySelectorAll('.cat-pill').forEach((x) => x.setAttribute('aria-pressed', x === p ? 'true' : 'false'));
    drawMenuGrid();
    if (menuState.q) track('search', { meta: { q: menuState.q, cat: menuState.cat } });
  }));
  $('#menu-print').addEventListener('click', () => window.print());
  drawMenuGrid();
}

function drawMenuGrid() {
  const grid = $('#menu-grid'); if (!grid) return;
  const q = menuState.q.toLowerCase();
  let list = state.menu.items;
  if (menuState.cat) list = list.filter((i) => i.category === menuState.cat);
  if (q) list = list.filter((i) => (i.name + ' ' + i.description + ' ' + (i.tags || []).join(' ')).toLowerCase().includes(q));
  const noteEl = $('#menu-note');
  if (!list.length) {
    grid.innerHTML = '';
    noteEl.innerHTML = `<div class="empty-state"><h3>No dishes match “${esc(menuState.q)}”</h3><p>Try “dosa”, “idli”, “biryani”, “millet”, “coffee” or clear the search.</p><button class="btn btn-soft btn-sm" id="menu-clear" style="margin-top:12px">Clear filters</button></div>`;
    $('#menu-clear')?.addEventListener('click', () => { menuState.q = ''; menuState.cat = ''; renderMenu(); });
    return;
  }
  noteEl.innerHTML = '';
  grid.innerHTML = list.map(dishCard).join('');
  bindDishCards(grid);
}

function dishCard(it) {
  const inCart = cart.all().find((c) => c.id === it.id);
  const tags = (it.tags || []).map((t) => `<span class="chip tag-${t}">${t.replace('-', ' ')}</span>`).join('');
  const photo = it.image ? `img/menu/${esc(it.image)}` : null;
  const tile = `img/tiles/tile-${esc(it.category)}.svg`;
  const img = `<img src="${photo || tile}" alt="${esc(photo ? it.name : '')}" loading="lazy" data-tile="${tile}" data-photo="${photo ? '1' : '0'}">`;
  const catGlyph = state.menu.categories.find((c) => c.slug === it.category)?.glyph || 'spoon';
  return `
  <article class="dish reveal" data-id="${it.id}">
    <div class="dish-img">
      ${img}
      <span class="dish-glyph" hidden>${icon(catGlyph)}</span>
      ${it.best_seller ? '<span class="dish-ribbon best">★ Best seller</span>' : ''}
      ${it.available ? '' : '<span class="dish-off">Sold out today</span>'}
    </div>
    <div class="dish-body">
      <div class="dish-top"><h3>${esc(it.name)}</h3><span class="dish-price">${fmtRs(it.price)}</span></div>
      <p class="dish-desc">${esc(it.description || '')}</p>
      ${tags ? `<div class="dish-tags">${tags}</div>` : ''}
      <div class="dish-foot">
        ${it.available ? (inCart
          ? `<div class="qty" role="group" aria-label="Quantity for ${esc(it.name)}"><button type="button" data-q="-1" aria-label="Decrease quantity">−</button><output>${inCart.qty}</output><button type="button" data-q="1" aria-label="Increase quantity">+</button></div>`
          : `<button class="btn btn-primary btn-sm" data-add>${icon('plus')} Add to cart</button>`)
        : `<button class="btn btn-ghost btn-sm" disabled>Unavailable</button>`}
      </div>
    </div>
  </article>`;
}

function bindDishCards(root) {
  root.querySelectorAll('[data-add]').forEach((b) => b.addEventListener('click', () => {
    const card = b.closest('[data-id]'); const id = Number(card.dataset.id);
    cart.add(id, 1); track('add_to_cart', { section: 'menu', meta: { id } });
    afterCartChange();
    refreshCard(card, id);
    toast('Added to cart');
  }));
  root.querySelectorAll('.qty button').forEach((b) => b.addEventListener('click', () => {
    const card = b.closest('[data-id]'); const id = Number(card.dataset.id);
    const cur = cart.all().find((c) => c.id === id); const next = (cur?.qty || 0) + Number(b.dataset.q);
    cart.setQty(id, next); afterCartChange(); refreshCard(card, id);
    if (next <= 0) toast('Removed from cart');
  }));
}
function refreshCard(card, id) {
  const it = state.menu.items.find((i) => i.id === id); if (!it) return;
  const holder = document.createElement('div');
  holder.innerHTML = dishCard(it).trim();
  const fresh = holder.firstElementChild;
  fresh.classList.add('in');
  card.replaceWith(fresh);
  bindDishCards(fresh);
}
function afterCartChange() { updateCartBadge(); if (state.slide === 'cart') renderCart(); if (state.slide === 'best') renderBest(); }

function updateCartBadge() {
  const n = cart.count();
  $$('[data-cart-badge]').forEach((b) => { b.hidden = n === 0; b.textContent = n > 99 ? '99+' : n; });
  // also the rail cart button
  const rb = $('.rail-btn[data-slide="cart"] .rail-badge');
  if (rb) { rb.hidden = n === 0; rb.textContent = n > 99 ? '99+' : n; }
}

/* ───────────── BEST SELLERS ───────────── */
function bestCard(it, rank) {
  const img = it.image ? `img/menu/${esc(it.image)}` : 'img/menu/thali.jpg';
  return `
  <article class="best-card reveal" data-id="${it.id}" tabindex="0" role="button" aria-label="${esc(it.name)}, ${fmtRs(it.price)} — view in menu">
    <span class="best-rank ${rank === 1 ? 'r1' : ''}">${rank}</span>
    <img src="${img}" alt="${esc(it.name)}" loading="lazy">
    <div class="best-info">
      <h3>${esc(it.name)}</h3>
      <div class="p">${fmtRs(it.price)}</div>
      <button class="add" data-add aria-label="Add ${esc(it.name)} to cart">${icon('plus')}</button>
    </div>
  </article>`;
}
function renderBest() {
  const el = $('#slide-best .slide-inner');
  const best = state.menu.items.filter((i) => i.best_seller).slice(0, 10);
  el.innerHTML = `
    <div class="sec-head">
      <div><span class="eyebrow">Top 10 · most ordered</span><h2>The <em>best sellers</em>, ranked by our regulars</h2>
      <p class="lead">Ten plates that keep Secunderabad coming back — crisp dosas, pillowy idlis and one very serious tiramisu. Tap any card to add it straight to your cart.</p></div>
      <button class="btn btn-ghost btn-sm" data-slide="menu">${icon('menu')} Full menu</button>
    </div>
    <div class="best-strip">
      ${best.map((it, i) => bestCard(it, i + 1)).join('')}
    </div>
    <div class="stat-row" style="margin-top:26px">
      <div class="stat-card"><b>${esc(state.site?.google?.rating || '4.6')}★</b><span>Google rating</span></div>
      <div class="stat-card"><b>${esc(state.site?.google?.count || '6,895')}</b><span>reviews on Google Maps</span></div>
      <div class="stat-card"><b>₹80–375</b><span>price range on the menu</span></div>
      <div class="stat-card"><b>7 AM</b><span>first dosa off the tawa</span></div>
    </div>
    ${footerHTML()}`;
  bindBestCards(el);
}
function bindBestCards(root) {
  root.querySelectorAll('.best-card').forEach((card) => {
    const add = (e) => { e.preventDefault(); e.stopPropagation(); const id = Number(card.dataset.id); cart.add(id, 1); track('add_to_cart', { section: 'best', meta: { id } }); afterCartChange(); toast('Added to cart'); };
    card.querySelector('[data-add]')?.addEventListener('click', add);
    card.addEventListener('click', (e) => { if (e.target.closest('[data-add]')) return; openDishSheet(Number(card.dataset.id)); });
    card.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDishSheet(Number(card.dataset.id)); } });
  });
}

/* dish quick-view sheet (uses the modal) */
function openDishSheet(id) {
  const it = state.menu.items.find((i) => i.id === id); if (!it) return;
  const inCart = cart.all().find((c) => c.id === id);
  const qty = inCart?.qty || 0;
  const modal = ensureDishModal();
  const dTile = `img/tiles/tile-${esc(it.category)}.svg`;
  modal.querySelector('[data-dm="img"]').innerHTML = `<img src="${it.image ? 'img/menu/' + esc(it.image) : dTile}" data-tile="${dTile}" data-photo="${it.image ? '1' : '0'}" alt="${it.image ? esc(it.name) : ''}">`;
  modal.querySelector('[data-dm="name"]').textContent = it.name;
  modal.querySelector('[data-dm="price"]').textContent = fmtRs(it.price);
  modal.querySelector('[data-dm="desc"]').textContent = it.description || '';
  modal.querySelector('[data-dm="tags"]').innerHTML = it.best_seller ? '<span class="chip tag-house-special">★ Best seller</span>' : '';
  const foot = modal.querySelector('[data-dm="foot"]');
  const paint = () => {
    const c = cart.all().find((x) => x.id === id);
    if (!it.available) { foot.innerHTML = '<button class="btn btn-ghost btn-block" disabled>Sold out today</button>'; return; }
    foot.innerHTML = c
      ? `<div class="qty"><button type="button" data-q="-1" aria-label="Decrease">−</button><output>${c.qty}</output><button type="button" data-q="1" aria-label="Increase">+</button></div><button class="btn btn-primary" data-dm-close>Done</button>`
      : `<button class="btn btn-primary btn-block" data-dm-add>${icon('plus')} Add to cart · ${fmtRs(it.price)}</button>`;
    foot.querySelector('[data-dm-add]')?.addEventListener('click', () => { cart.add(id, 1); afterCartChange(); paint(); toast('Added to cart'); track('add_to_cart', { section: 'quickview', meta: { id } }); });
    foot.querySelectorAll('.qty button').forEach((b) => b.addEventListener('click', () => { const c2 = cart.all().find((x) => x.id === id); cart.setQty(id, (c2?.qty || 0) + Number(b.dataset.q)); afterCartChange(); paint(); }));
    foot.querySelector('[data-dm-close]')?.addEventListener('click', () => modal.classList.remove('open'));
  };
  paint();
  modal.classList.add('open');
}
function ensureDishModal() {
  let m = $('#dish-modal');
  if (m) return m;
  m = document.createElement('div');
  m.id = 'dish-modal'; m.className = 'modal-backdrop';
  m.innerHTML = `<div class="modal" role="dialog" aria-modal="true" style="width:min(520px,100%);text-align:left;padding:0;overflow:hidden">
    <button class="m-close" data-dm-x aria-label="Close" style="background:rgba(0,0,0,.35);color:#fff;z-index:2">${icon('close')}</button>
    <div data-dm="img" style="aspect-ratio:16/9;background:var(--c-bg-2)"></div>
    <div style="padding:20px 22px 22px">
      <div style="display:flex;justify-content:space-between;gap:12px;align-items:baseline"><h3 style="font-size:28px" data-dm="name"></h3><span style="font-family:var(--f-display);font-weight:700;font-size:24px;color:var(--c-primary)" data-dm="price"></span></div>
      <p style="margin:8px 0 10px;font-size:14px;color:var(--c-ink-2)" data-dm="desc"></p>
      <div data-dm="tags" style="margin-bottom:14px"></div>
      <div class="dish-foot" data-dm="foot" style="display:flex;gap:10px;align-items:center"></div>
    </div></div>`;
  document.body.appendChild(m);
  m.addEventListener('click', (e) => { if (e.target === m || e.target.closest('[data-dm-x]')) m.classList.remove('open'); });
  const style = document.createElement('style');
  style.textContent = `#dish-modal [data-dm="img"] img{width:100%;height:100%;object-fit:cover}`;
  document.head.appendChild(style);
  return m;
}

/* ───────────── RESERVE ───────────── */
function renderReserve() {
  const el = $('#slide-reserve .slide-inner');
  const r = state.reserve;
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });   // IST calendar date
  const maxD = new Date(Date.now() + 30 * 86400e3).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  el.innerHTML = `
    <div class="sec-head">
      <div><span class="eyebrow">Reserve a table · ₹100 fee, fully adjusted against your bill</span><h2>Book a <em>quiet corner</em> in two clicks</h2>
      <p class="lead">65% of our tables can be reserved online — 26 of 40 — in 2-hour slots from 7 AM to 11 PM. Pick a day and how many are coming; you'll get a reservation number and a table number instantly. Please arrive within 15 minutes of your slot.</p></div>
    </div>
    ${!state.user ? `<div class="alert alert-info">${icon('user')}<span>Please <button class="link" data-slide="account">sign in</button> first — reservations need a verified account so we can send you the reservation number.</span></div>` : (!state.user.emailVerified ? `<div class="alert alert-error">${icon('alert')}<span>Your email isn't verified yet. <button class="link" data-slide="account" data-goto="verify">Verify it</button> — then come back to reserve.</span></div>` : '')}
    <div class="reserve-layout">
      <div class="card">
        <h3>1 · When are you coming?</h3>
        <div class="form-row" style="margin-top:12px">
          <div class="form-field"><label for="rv-date">Date <span class="req">*</span></label><input type="date" id="rv-date" min="${today}" max="${maxD}" value="${esc(r.date || today)}"></div>
          <div class="form-field"><label for="rv-party">Guests <span class="req">*</span></label>
            <select id="rv-party">${Array.from({ length: 12 }, (_, i) => `<option value="${i + 1}" ${Number(r.party) === i + 1 ? 'selected' : ''}>${i + 1} ${i === 0 ? 'guest' : 'guests'}</option>`).join('')}</select>
          </div>
        </div>
        <h3 style="margin-top:8px">2 · Pick a 2-hour slot</h3>
        <p class="hint" style="margin-bottom:10px">Open 7:00 AM – 11:00 PM. The last slot starts at 9:00 PM.</p>
        <div class="slot-grid" id="slot-grid"><div class="loading-block"><span class="spinner"></span></div></div>
        <div id="reserve-msg" aria-live="polite" style="margin-top:14px"></div>
      </div>
      <div class="card" id="reserve-side">
        ${r.result ? reserveTicket(r.result) : `
        <h3>Your booking</h3>
        <p class="hint">A ₹100 reservation fee applies per booking and is adjusted in full against your food bill.</p>
        <div style="margin:14px 0 4px">
          <div class="sum-row"><span>Reservation fee</span><span>₹100</span></div>
          <div class="sum-row"><span>Adjusted against your bill</span><span style="color:var(--c-green)">−₹100</span></div>
          <div class="sum-row total"><span>Net cost to you</span><b>₹0</b></div>
        </div>
        <div class="alert alert-info" style="margin-top:12px">${icon('clock')}<span>Free cancellation up to 2 hours before your slot. After that the fee is non-refundable, and tables are held only 15 minutes past the slot time.</span></div>
        <button class="btn btn-primary btn-block btn-lg" id="reserve-go">${icon('reserve')} Select a slot to continue</button>
        <button class="btn btn-ghost btn-block" style="margin-top:8px" data-slide="account">${icon('user')} ${state.user ? 'Your reservations' : 'Sign in / Sign up'}</button>`}
      </div>
    </div>
    ${footerHTML()}`;
  $('#rv-date').addEventListener('change', (e) => { state.reserve.date = e.target.value; state.reserve.result = null; loadSlots(); renderReserve(); });
  $('#rv-party').addEventListener('change', (e) => { state.reserve.party = Number(e.target.value); state.reserve.result = null; loadSlots(); renderReserve(); });
  loadSlots();
  $('#reserve-go')?.addEventListener('click', submitReservation);
}
function reserveTicket(r) {
  return `<div class="resv-ticket">
    <span class="eyebrow" style="justify-content:center;display:flex">Booking confirmed</span>
    <div class="no">${esc(r.resNo)}</div>
    <div class="tno" aria-label="Table ${esc(r.tableNo)}">${esc(r.tableNo.replace(/^T/, ''))}</div>
    <p style="font-size:13px;color:var(--c-muted)">Table ${esc(r.tableNo)} is yours · show this at the door</p>
    <div class="resv-meta">
      <div><span>Date</span><b>${esc(fmtDate(r.date, { weekday: 'short', day: 'numeric', month: 'short' }))}</b></div>
      <div><span>Time</span><b>${esc(r.slotLabel)}</b></div>
      <div><span>Guests</span><b>${esc(r.partySize)}</b></div>
      <div><span>Fee paid</span><b>₹${esc(r.fee)} · adjusted on bill</b></div>
    </div>
    <div style="display:flex;gap:8px;justify-content:center;margin-top:16px;flex-wrap:wrap">
      <button class="btn btn-soft btn-sm" id="resv-copy">${icon('copy')} Copy booking</button>
      <button class="btn btn-ghost btn-sm" data-slide="account">${icon('reserve')} My reservations</button>
    </div>
    <p class="hint" style="margin-top:12px;font-size:12px">Payment ref: ${esc(r.paymentRef)} · A confirmation email is on its way.</p>
  </div>`;
}
async function loadSlots() {
  const grid = $('#slot-grid'); if (!grid) return;
  const date = $('#rv-date')?.value; const party = Number($('#rv-party')?.value || 2);
  if (!date) return;
  state.reserve.date = date; state.reserve.party = party;
  grid.innerHTML = `<div class="loading-block" style="grid-column:1/-1"><span class="spinner"></span></div>`;
  const res = await api(`/availability?date=${encodeURIComponent(date)}&party=${party}`);
  if (!res.ok) { grid.innerHTML = `<div class="alert alert-error" style="grid-column:1/-1">${icon('alert')}<span>${esc(res.data.error || 'Could not load slots.')}</span></div>`; return; }
  state.reserve.slots = res.data.slots;
  if (!state.reserve.slot || !res.data.slots.some((s) => s.slot === state.reserve.slot && s.available)) state.reserve.slot = '';
  paintSlots();
}
function paintSlots() {
  const grid = $('#slot-grid'); if (!grid) return;
  const slots = state.reserve.slots || [];
  if (!slots.length) { grid.innerHTML = ''; return; }
  grid.innerHTML = slots.map((s) => `<button type="button" class="slot" data-slot="${s.slot}" ${s.available ? '' : 'disabled'} aria-pressed="${state.reserve.slot === s.slot}">${esc(s.label)}<small>${s.available ? (state.reserve.slot === s.slot ? 'Selected' : 'Available') : (s.slot <= new Date().toTimeString().slice(0, 5) ? 'Already past' : 'Fully booked')}</small></button>`).join('');
  grid.querySelectorAll('.slot:not([disabled])').forEach((b) => b.addEventListener('click', () => {
    state.reserve.slot = b.dataset.slot;
    paintSlots();
    const go = $('#reserve-go');
    if (go) { go.textContent = ''; go.innerHTML = `${icon('reserve')} Reserve table · pay ₹100`; go.disabled = false; }
  }));
}
async function submitReservation() {
  const r = state.reserve;
  const msg = $('#reserve-msg');
  if (!state.user) { formAlert(msg, 'Please sign in first — reservations need a verified account.', 'error'); return; }
  if (!state.user.emailVerified) { formAlert(msg, 'Please verify your email address first.', 'error'); return; }
  if (!r.slot) { formAlert(msg, 'Pick a time slot first.', 'error'); return; }
  const pay = await choosePayment('Pay the ₹100 table reservation fee');
  if (!pay) return;
  const btn = $('#reserve-go'); busy(btn, true);
  const res = await api('/reserve', { method: 'POST', body: { date: r.date, slot: r.slot, partySize: r.party, paymentMethod: pay.method, upi: pay.upi, card: pay.card } });
  busy(btn, false);
  if (!res.ok) { formAlert(msg, res.data.error || 'Could not reserve. Please try again.', 'error'); return; }
  r.result = res.data.reservation;
  track('reserve_confirmed', { section: 'reserve', meta: { resNo: r.result.resNo } });
  await openModal({ icon: 'checkCircle', tone: 'ok', title: 'Table booked!', text: `Reservation ${r.result.resNo} · Table ${r.result.tableNo} · ${r.result.slotLabel}, ${fmtDate(r.result.date)}. A confirmation email is on its way.`, okText: 'Done', hideCancel: true });
  renderReserve();
  $('#resv-copy')?.addEventListener('click', (e) => copyText(`KAADHALE reservation ${r.result.resNo} — table ${r.result.tableNo}, ${r.result.slotLabel}, ${r.result.date}, ${r.result.partySize} guests`, e.currentTarget));
}

/* payment chooser used by reserve + checkout — returns {method, upi?, card?} or null */
function choosePayment(title) {
  return new Promise((resolve) => {
    const m = document.createElement('div');
    m.className = 'modal-backdrop open';
    m.innerHTML = `<div class="modal" role="dialog" aria-modal="true" style="text-align:left;width:min(460px,100%)">
      <button class="m-close" data-pm-x aria-label="Close">${icon('close')}</button>
      <div class="m-icon info" style="margin:0 0 10px">${icon('card')}</div>
      <h3 style="font-size:24px">${esc(title)}</h3>
      <p style="margin-bottom:14px;font-size:13.5px">Demo checkout: no real money moves. Use any valid test card or UPI ID. Try card <b>4111 1111 1111 1111</b> with any future expiry and CVV 123.</p>
      <div class="pay-pick">
        <label class="pay-opt"><input type="radio" name="pm" value="upi" checked>${icon('upi')} UPI</label>
        <label class="pay-opt"><input type="radio" name="pm" value="card">${icon('card')} Card</label>
      </div>
      <div id="pm-upi"><div class="form-field"><label for="pm-vpa">UPI ID</label><input id="pm-vpa" placeholder="yourname@bank" autocomplete="off"><div class="err" data-perr="upi"></div></div></div>
      <div id="pm-card" hidden>
        <div class="form-field"><label for="pm-num">Card number</label><input id="pm-num" inputmode="numeric" placeholder="4111 1111 1111 1111" autocomplete="cc-number" maxlength="19"></div>
        <div class="form-row">
          <div class="form-field"><label for="pm-exp">Expiry (MM/YY)</label><input id="pm-exp" placeholder="12/28" maxlength="5" autocomplete="cc-exp"></div>
          <div class="form-field"><label for="pm-cvv">CVV</label><input id="pm-cvv" type="password" inputmode="numeric" maxlength="4" placeholder="•••" autocomplete="cc-csc"></div>
        </div>
        <div class="form-field"><label for="pm-name">Name on card</label><input id="pm-name" autocomplete="cc-name"></div>
        <div class="err" data-perr="card"></div>
      </div>
      <div class="alert alert-error" id="pm-err" hidden></div>
      <button class="btn btn-primary btn-block btn-lg" id="pm-go">${icon('shield')} Pay securely</button>
    </div>`;
    document.body.appendChild(m);
    const close = (val) => { m.remove(); resolve(val); };
    m.addEventListener('click', (e) => { if (e.target === m || e.target.closest('[data-pm-x]')) close(null); });
    m.querySelectorAll('input[name="pm"]').forEach((r) => r.addEventListener('change', () => {
      const upi = m.querySelector('input[name="pm"]:checked').value === 'upi';
      m.querySelector('#pm-upi').hidden = !upi; m.querySelector('#pm-card').hidden = upi;
    }));
    const num = m.querySelector('#pm-num');
    num.addEventListener('input', () => { num.value = num.value.replace(/\D/g, '').slice(0, 19).replace(/(.{4})/g, '$1 ').trim(); });
    const exp = m.querySelector('#pm-exp');
    exp.addEventListener('input', () => { let v = exp.value.replace(/\D/g, '').slice(0, 4); if (v.length > 2) v = v.slice(0, 2) + '/' + v.slice(2); exp.value = v; });
    m.querySelector('#pm-cvv').addEventListener('input', (e) => { e.target.value = e.target.value.replace(/\D/g, '').slice(0, 4); });
    m.querySelector('#pm-go').addEventListener('click', () => {
      const errEl = m.querySelector('#pm-err'); errEl.hidden = true;
      const method = m.querySelector('input[name="pm"]:checked').value;
      if (method === 'upi') {
        const vpa = m.querySelector('#pm-vpa').value.trim();
        if (!/^[a-zA-Z0-9._-]{2,64}@[a-zA-Z][a-zA-Z0-9.]{1,32}$/.test(vpa)) {
          errEl.hidden = false; errEl.innerHTML = `${icon('alert')}<span>Enter a valid UPI ID like yourname@bank.</span>`; return;
        }
        close({ method: 'upi', upi: vpa });
      } else {
        const number = num.value.trim(), name = m.querySelector('#pm-name').value.trim(), expiry = exp.value.trim(), cvv = m.querySelector('#pm-cvv').value.trim();
        if (number.replace(/\D/g, '').length < 13) { errEl.hidden = false; errEl.innerHTML = `${icon('alert')}<span>Card number looks short — enter all 16 digits.</span>`; return; }
        if (!/^\d{2}\/\d{2}$/.test(expiry)) { errEl.hidden = false; errEl.innerHTML = `${icon('alert')}<span>Expiry must look like 12/28.</span>`; return; }
        if (cvv.length < 3) { errEl.hidden = false; errEl.innerHTML = `${icon('alert')}<span>CVV is 3 digits (4 for Amex).</span>`; return; }
        if (name.length < 2) { errEl.hidden = false; errEl.innerHTML = `${icon('alert')}<span>Enter the name on the card.</span>`; return; }
        close({ method: 'card', card: { number, name, expiry, cvv } });
      }
    });
    setTimeout(() => m.querySelector(m.querySelector('input[name="pm"]:checked').value === 'upi' ? '#pm-vpa' : '#pm-num').focus(), 60);
  });
}

/* ───────────── CART ───────────── */
function cartDetails() {
  const items = cart.all().map((c) => { const m = state.menu.items.find((i) => i.id === c.id); return m ? { ...m, qty: c.qty } : null; }).filter(Boolean);
  const subtotal = items.reduce((s, i) => s + i.price * i.qty, 0);
  const tax = Math.round(subtotal * 0.05);
  const type = state.checkout.type;
  const deliveryFee = type === 'delivery' && subtotal > 0 ? 40 : 0;
  return { items, subtotal, tax, deliveryFee, total: subtotal + tax + deliveryFee };
}
function renderCart() {
  const el = $('#slide-cart .slide-inner');
  const { items, subtotal, tax, deliveryFee, total } = cartDetails();
  const type = state.checkout.type;
  const user = state.user;
  if (!items.length) {
    el.innerHTML = `
      <div class="sec-head"><div><span class="eyebrow">Your cart</span><h2>Nothing here <em>yet</em></h2></div></div>
      <div class="card"><div class="empty-state">${icon('cart')}<h3>Your cart is empty</h3>
      <p>Browse the menu and add a ghee roast dosa — or a filter coffee to keep you company.</p>
      <button class="btn btn-primary" style="margin-top:14px" data-slide="menu">${icon('menu')} Explore Menu</button></div></div>
      ${footerHTML()}`;
    return;
  }
  el.innerHTML = `
    <div class="sec-head">
      <div><span class="eyebrow">Your cart · ${items.reduce((s, i) => s + i.qty, 0)} items</span><h2>Almost <em>there</em></h2></div>
      <button class="btn btn-ghost btn-sm" id="cart-clear">${icon('del')} Clear cart</button>
    </div>
    <div class="cart-layout">
      <div class="card">
        ${items.map((it) => `
          <div class="cart-line" data-id="${it.id}">
            <div class="cart-thumb"><img src="${it.image ? 'img/menu/' + esc(it.image) : 'img/tiles/tile-' + esc(it.category) + '.svg'}" alt="" data-tile="img/tiles/tile-${esc(it.category)}.svg" data-photo="${it.image ? '1' : '0'}"></div>
            <div class="cl-main"><div class="cl-name">${esc(it.name)}</div><div class="cl-price">${fmtRs(it.price)} each</div>
              <div style="margin-top:6px;display:flex;align-items:center;gap:10px"><div class="qty sm" role="group" aria-label="Quantity">
                <button type="button" data-q="-1" aria-label="Decrease ${esc(it.name)}">−</button><output>${it.qty}</output><button type="button" data-q="1" aria-label="Increase ${esc(it.name)}">+</button></div>
                <button class="cart-remove" data-rm type="button">Remove</button></div>
            </div>
            <div class="cl-total">${fmtRs(it.price * it.qty)}</div>
          </div>`).join('')}
        <div class="divider-dot" style="margin:20px 0 14px">How would you like it?</div>
        <div class="type-pick" role="radiogroup" aria-label="Order type">
          ${[['delivery', 'delivery', 'Delivery', '+₹40 · 35–45 min'], ['takeaway', 'bag', 'Takeaway', 'Pick up in ~25 min'], ['dinein', 'dine', 'Dine-in', 'Eat at the table']].map(([v, ic, label, sub]) => `
          <label class="type-opt"><input type="radio" name="otype" value="${v}" ${type === v ? 'checked' : ''}>${icon(ic)}<span><b>${label}</b><small>${sub}</small></span></label>`).join('')}
        </div>
        <div id="checkout-fields"></div>
      </div>
      <div class="card">
        <h3>Bill</h3>
        <div style="margin-top:10px">
          <div class="sum-row"><span>Items (${items.reduce((s, i) => s + i.qty, 0)})</span><span>${fmtRs(subtotal)}</span></div>
          <div class="sum-row"><span>GST (5%)</span><span>${fmtRs(tax)}</span></div>
          <div class="sum-row"><span>Delivery fee</span><span>${deliveryFee ? fmtRs(deliveryFee) : '—'}</span></div>
          <div class="sum-row total"><span>Total</span><b>${fmtRs(total)}</b></div>
        </div>
        ${!user ? `<div class="alert alert-info" style="margin-top:14px">${icon('user')}<span>You need to <button class="link" data-slide="account">sign in</button> (with a verified email) before checking out.</span></div>` : !user.emailVerified ? `<div class="alert alert-error" style="margin-top:14px">${icon('alert')}<span>Verify your email to check out. <button class="link" data-slide="account" data-goto="verify">Verify now</button></span></div>` : ''}
        <div id="cart-msg" aria-live="polite" style="margin-top:12px"></div>
        <button class="btn btn-primary btn-block btn-lg" id="checkout-go" style="margin-top:12px" ${!user || !user.emailVerified ? 'disabled' : ''}>${icon('shield')} Pay ${fmtRs(total)} & place order</button>
        <p class="hint" style="margin-top:10px;font-size:12px;text-align:center">Card & UPI accepted · demo checkout · ₹100 table fee never applies to orders</p>
      </div>
    </div>
    ${footerHTML()}`;

  el.querySelectorAll('.cart-line .qty button').forEach((b) => b.addEventListener('click', () => {
    const id = Number(b.closest('[data-id]').dataset.id);
    const cur = cart.all().find((c) => c.id === id);
    cart.setQty(id, (cur?.qty || 0) + Number(b.dataset.q)); afterCartChange(); renderCart();
  }));
  el.querySelectorAll('[data-rm]').forEach((b) => b.addEventListener('click', () => { cart.remove(Number(b.closest('[data-id]').dataset.id)); afterCartChange(); renderCart(); toast('Removed from cart'); }));
  $('#cart-clear').addEventListener('click', async () => {
    const yes = await openModal({ icon: 'alert', tone: 'warn', title: 'Clear your cart?', text: 'All items will be removed.', okText: 'Clear cart', cancelText: 'Keep items' });
    if (yes) { cart.clear(); afterCartChange(); renderCart(); toast('Cart cleared'); }
  });
  el.querySelectorAll('input[name="otype"]').forEach((r) => r.addEventListener('change', () => { state.checkout.type = r.value; renderCart(); }));
  paintCheckoutFields();
  $('#checkout-go')?.addEventListener('click', placeOrder);
}

function paintCheckoutFields() {
  const holder = $('#checkout-fields'); if (!holder) return;
  const type = state.checkout.type;
  const u = state.user || {};
  holder.innerHTML = `
    <div class="form-row">
      <div class="form-field"><label for="co-phone">Mobile number <span class="req">*</span></label><input id="co-phone" type="tel" inputmode="numeric" placeholder="10-digit mobile" value="${esc(u.phone || '')}" autocomplete="tel"><div class="err" data-err="phone"></div></div>
      ${type === 'dinein' ? `<div class="form-field"><label for="co-table">Table number (if seated)</label><input id="co-table" placeholder="e.g. T12 — we'll find you"></div>` : `<div class="form-field"><label for="co-when">${type === 'delivery' ? 'Delivery area' : 'Pickup time'}</label><input id="co-when" value="${type === 'delivery' ? 'Secunderabad · within 5 km' : 'Today, ~25 min'}" readonly></div>`}
    </div>
    ${type === 'delivery' ? `<div class="form-field"><label for="co-addr">Delivery address <span class="req">*</span></label><textarea id="co-addr" placeholder="House no, street, area, landmark, pincode">${esc(store.get('kdl_addr', ''))}</textarea><div class="err" data-err="address"></div></div>` : ''}
    <div class="form-field"><label for="co-notes">Kitchen notes (optional)</label><input id="co-notes" maxlength="300" placeholder="Less spicy, no coriander, extra chutney…"></div>
    <label class="checkbox" style="margin:4px 0 14px"><input type="checkbox" id="co-consent"> <span>I accept the <button type="button" class="link" data-slide="legal" data-tab="terms">Terms</button> and <button type="button" class="link" data-slide="legal" data-tab="refund">Refund Policy</button>, and confirm the details above are correct. <span class="req">*</span></span></label>
    <div class="err" data-err="consent" style="margin:-8px 0 8px"></div>`;
}

async function placeOrder() {
  const msg = $('#cart-msg');
  const { items, total } = cartDetails();
  const type = state.checkout.type;
  const phone = $('#co-phone')?.value.trim();
  const address = $('#co-addr')?.value.trim() || '';
  const notes = $('#co-notes')?.value.trim() || '';
  const consent = $('#co-consent')?.checked;
  if (!/^[6-9]\d{9}$/.test(phone.replace(/\D/g, ''))) { showError($('#checkout-fields'), 'phone', 'Enter a valid 10-digit Indian mobile number.'); return; }
  if (type === 'delivery' && address.length < 15) { showError($('#checkout-fields'), 'address', 'Please enter your full address (house, street, area, pincode).'); return; }
  if (!consent) { $('#checkout-fields [data-err="consent"]').textContent = 'Please accept the Terms and Refund Policy.'; return; }
  const pay = await choosePayment(`Pay ${fmtRs(total)}`);
  if (!pay) return;
  if (type === 'delivery') store.set('kdl_addr', address);
  const btn = $('#checkout-go'); busy(btn, true);
  formAlert(msg, '');
  const res = await api('/orders', { method: 'POST', body: { type, items: items.map((i) => ({ id: i.id, qty: i.qty })), phone, address, notes, consent: true, paymentMethod: pay.method, upi: pay.upi, card: pay.card } });
  busy(btn, false);
  if (!res.ok) { formAlert(msg, res.data.error || 'Could not place the order. Please try again.', 'error'); return; }
  const o = res.data.order;
  cart.clear(); afterCartChange();
  track('order_placed', { section: 'cart', meta: { orderNo: o.orderNo, total: o.total } });
  await openModal({ icon: 'checkCircle', tone: 'ok', title: 'Order placed — thank you!', text: `Order ${o.orderNo} · ${fmtRs(o.total)} paid · ${o.type === 'delivery' ? 'arriving in about 35–45 minutes' : o.type === 'takeaway' ? 'ready for pickup in about 25 minutes' : 'your food is on its way to your table'}. Track it under Your Account → Orders.`, okText: 'Track my order', hideCancel: true });
  renderCart();
  showSlide('account');
  setAccountTab('orders');
}

/* ───────────── ACCOUNT ───────────── */
const accountState = { tab: 'signin', view: 'auth' };
function setAccountTab(tab) { accountState.tab = tab; renderAccount(); }
function renderAccount() {
  const el = $('#slide-account .slide-inner');
  if (!state.user) {
    el.innerHTML = `
      <div class="sec-head"><div><span class="eyebrow">Your account</span><h2>Sign in, or <em>join the table</em></h2>
      <p class="lead">Create an account to reserve tables, keep your cart and track orders. We email a verification link — it takes a few seconds.</p></div></div>
      <div class="auth-wrap">
        <div class="tabs" role="tablist" aria-label="Sign in or sign up">
          <button role="tab" id="tab-signin" aria-selected="${accountState.tab === 'signin'}" data-atab="signin">Sign in</button>
          <button role="tab" id="tab-signup" aria-selected="${accountState.tab === 'signup'}" data-atab="signup">Create account</button>
        </div>
        <div class="card" id="auth-card"></div>
        <p class="hint" style="text-align:center;margin-top:12px;font-size:12.5px">Demo customer for testing: <b>demo@kaadhale.in</b> · <b>DemoUser@2026</b></p>
      </div>${footerHTML()}`;
    el.querySelectorAll('[data-atab]').forEach((b) => b.addEventListener('click', () => { accountState.tab = b.dataset.atab; renderAccount(); }));
    paintAuthCard();
    return;
  }
  const u = state.user;
  el.innerHTML = `
    <div class="sec-head"><div><span class="eyebrow">Your account</span><h2>Namaste, <em>${esc(u.name.split(' ')[0])}</em></h2></div>
      <button class="btn btn-ghost btn-sm" id="logout-btn">${icon('logout')} Sign out</button></div>
    <div class="card acct-head">
      <div class="avatar" aria-hidden="true">${esc((u.name || '?').trim().charAt(0).toUpperCase())}</div>
      <div style="flex:1;min-width:200px">
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><b style="font-size:17px">${esc(u.name)}</b>
        ${u.emailVerified ? '<span class="verified-pill">Email verified</span>' : '<span class="unverified-pill">Email not verified</span>'}
        ${u.role === 'admin' ? '<span class="verified-pill" style="background:var(--c-primary-soft);color:var(--c-primary)">Admin</span>' : ''}</div>
        <div class="hint">${esc(u.email)}${u.phone ? ' · ' + esc(u.phone) : ''}</div>
      </div>
      ${u.role === 'admin' ? `<a class="btn btn-primary btn-sm" href="/admin.html">${icon('shield')} Open admin panel</a>` : ''}
    </div>
    ${!u.emailVerified ? `<div class="alert alert-error" id="verify-banner">${icon('alert')}<span>Your email isn't verified yet. Check your inbox for the link, or <button class="link" id="resend-verification">send a new verification email</button>.</span></div>` : ''}
    <div class="acct-tabs" role="tablist" aria-label="Account sections">
      ${[['orders', 'Orders'], ['reservations', 'Reservations'], ['profile', 'Profile & security']].map(([t, l]) => `<button class="acct-tab" role="tab" aria-selected="${accountState.tab === t}" data-acct="${t}">${l}</button>`).join('')}
    </div>
    <div id="acct-panel"><div class="loading-block"><span class="spinner"></span></div></div>
    ${footerHTML()}`;
  $('#logout-btn').addEventListener('click', async () => {
    const yes = await openModal({ icon: 'logout', tone: 'info', title: 'Sign out?', text: 'Your cart stays saved on this device.', okText: 'Sign out', cancelText: 'Stay' });
    if (!yes) return;
    await api('/auth/logout', { method: 'POST' });
    state.user = null; toast('Signed out'); renderAccount(); renderReserve(); renderCart();
  });
  $('#resend-verification')?.addEventListener('click', async (e) => {
    const r = await api('/auth/resend-verification', { method: 'POST', body: { email: u.email } });
    if (r.data.devVerifyUrl) showDevVerifyLink(r.data.devVerifyUrl);
    else toast(r.data.message || 'Verification email sent');
  });
  el.querySelectorAll('[data-acct]').forEach((b) => b.addEventListener('click', () => { accountState.tab = b.dataset.acct; renderAccount(); }));
  if (!accountState.tab || accountState.tab === 'signin' || accountState.tab === 'signup') accountState.tab = 'orders';
  paintAccountPanel();
}

function paintAuthCard() {
  const card = $('#auth-card'); if (!card) return;
  if (accountState.tab === 'signin') {
    card.innerHTML = `
      <h3>Welcome back</h3>
      <p class="hint" style="margin-bottom:14px">Sign in to reserve tables, order and see your history.</p>
      <div id="auth-msg" aria-live="polite"></div>
      <form id="signin-form" novalidate>
        <div class="form-field"><label for="si-email">Email <span class="req">*</span></label><input id="si-email" name="email" type="email" autocomplete="email" required><div class="err" data-err="email"></div></div>
        <div class="form-field"><label for="si-pw">Password <span class="req">*</span></label>
          <div class="pw-wrap"><input id="si-pw" name="password" type="password" autocomplete="current-password" required><button type="button" class="pw-toggle" aria-label="Show password">${icon('eye')}</button></div>
          <div class="err" data-err="password"></div></div>
        <button class="btn btn-primary btn-block btn-lg" type="submit" data-busy-text="Signing in…">${icon('user')} Sign in</button>
      </form>`;
    bindPasswordToggles(card);
    $('#signin-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = e.target; clearErrors(f); formAlert($('#auth-msg'), '');
      const email = f.email.value.trim(), password = f.password.value;
      let bad = false;
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { showError(f, 'email', 'Enter a valid email address.'); bad = true; }
      if (!password) { showError(f, 'password', 'Enter your password.'); bad = true; }
      if (bad) return;
      const btn = f.querySelector('button[type="submit"]'); busy(btn, true);
      const r = await api('/auth/login', { method: 'POST', body: { email, password } });
      busy(btn, false);
      if (!r.ok) { formAlert($('#auth-msg'), r.data.error || 'Could not sign in.', 'error'); return; }
      state.user = r.data.user;
      toast(`Welcome back, ${state.user.name.split(' ')[0]}`);
      track('login', { section: 'account' });
      accountState.tab = 'orders';
      renderAccount(); renderReserve(); renderCart(); renderChrome();
    });
  } else {
    card.innerHTML = `
      <h3>Create your account</h3>
      <p class="hint" style="margin-bottom:14px">Signing up is required before you can reserve a table or use your cart.</p>
      <div id="auth-msg" aria-live="polite"></div>
      <form id="signup-form" novalidate>
        <div class="form-field"><label for="su-name">Full name <span class="req">*</span></label><input id="su-name" name="name" autocomplete="name" required><div class="err" data-err="name"></div></div>
        <div class="form-field"><label for="su-email">Email <span class="req">*</span></label><input id="su-email" name="email" type="email" autocomplete="email" required><div class="err" data-err="email"></div></div>
        <div class="form-field"><label for="su-phone">Mobile number (optional)</label><input id="su-phone" name="phone" type="tel" inputmode="numeric" autocomplete="tel" placeholder="10-digit Indian number"><div class="err" data-err="phone"></div></div>
        <div class="form-field"><label for="su-pw">Password <span class="req">*</span></label>
          <div class="pw-wrap"><input id="su-pw" name="password" type="password" autocomplete="new-password" required minlength="8"><button type="button" class="pw-toggle" aria-label="Show password">${icon('eye')}</button></div>
          <div class="pw-meter" aria-hidden="true"><i id="pw-bar"></i></div>
          <div class="hint" style="font-size:12px">At least 8 characters with a letter and a number.</div>
          <div class="err" data-err="password"></div></div>
        <div class="form-field"><label for="su-pw2">Repeat password <span class="req">*</span></label>
          <div class="pw-wrap"><input id="su-pw2" name="password2" type="password" autocomplete="new-password" required><button type="button" class="pw-toggle" aria-label="Show password">${icon('eye')}</button></div>
          <div class="err" data-err="password2"></div></div>
        <label class="checkbox" style="margin-bottom:14px"><input type="checkbox" name="consent" id="su-consent"> <span>I agree to the <button type="button" class="link" data-slide="legal" data-tab="terms">Terms</button> and <button type="button" class="link" data-slide="legal" data-tab="privacy">Privacy Policy</button>. I'm happy to receive a verification email. <span class="req">*</span></span></label>
        <div class="err" data-err="consent" style="margin:-10px 0 10px"></div>
        <button class="btn btn-primary btn-block btn-lg" type="submit" data-busy-text="Creating account…">${icon('check')} Create my account</button>
      </form>`;
    bindPasswordToggles(card);
    const pw = $('#su-pw');
    pw.addEventListener('input', () => {
      const s = passwordStrength(pw.value);
      const bar = $('#pw-bar');
      bar.style.width = [0, 25, 50, 75, 100][s] + '%';
      bar.style.background = ['var(--c-red)', 'var(--c-red)', 'var(--c-gold)', 'var(--c-primary)', 'var(--c-green)'][s];
    });
    $('#signup-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = e.target; clearErrors(f); formAlert($('#auth-msg'), '');
      const g = (n) => { const el = f.elements.namedItem(n); return el ? el.value : ''; };
      const name = g('name').trim(), email = g('email').trim(), phone = g('phone').trim(), password = g('password'), password2 = g('password2'), consent = !!f.elements.namedItem('consent').checked;
      let bad = false;
      if (name.length < 2) { showError(f, 'name', 'Please enter your name.'); bad = true; }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { showError(f, 'email', 'Enter a valid email address.'); bad = true; }
      if (phone && !/^[6-9]\d{9}$/.test(phone.replace(/\D/g, ''))) { showError(f, 'phone', 'Enter a 10-digit Indian mobile number, or leave it blank.'); bad = true; }
      if (password.length < 8 || !/[a-zA-Z]/.test(password) || !/\d/.test(password)) { showError(f, 'password', 'Use at least 8 characters including a letter and a number.'); bad = true; }
      if (password !== password2) { showError(f, 'password2', 'Passwords do not match.'); bad = true; }
      if (!consent) { f.querySelector('[data-err="consent"]').textContent = 'Please accept the Terms and Privacy Policy to continue.'; bad = true; }
      if (bad) return;
      const btn = f.querySelector('button[type="submit"]'); busy(btn, true);
      const r = await api('/auth/signup', { method: 'POST', body: { name, email, phone: phone || undefined, password, consent: true } });
      busy(btn, false);
      if (!r.ok) { formAlert($('#auth-msg'), r.data.error || 'Could not create the account.', 'error'); return; }
      formAlert($('#auth-msg'), r.data.message, 'success');
      track('signup', { section: 'account' });
      if (r.data.devVerifyUrl) showDevVerifyLink(r.data.devVerifyUrl, email);
      else {
        // production mode: no link surfaced, ask them to check inbox
        const card = $('#auth-card');
        card.insertAdjacentHTML('beforeend', `<div class="alert alert-info" style="margin-top:14px">${icon('mail')}<span>Open the link in the verification email to activate your account, then sign in.</span></div>`);
      }
    });
  }
}

/** In console email mode the verification link is returned so the flow can be tested without an inbox. */
function showDevVerifyLink(url, email) {
  const holder = $('#auth-card');
  if (!holder) return;
  const box = document.createElement('div');
  box.className = 'alert alert-info';
  box.style.cssText = 'margin-top:14px;flex-direction:column;align-items:flex-start';
  box.innerHTML = `<span style="display:flex;gap:8px;align-items:flex-start">${icon('mail')}<span><b>Demo email mode.</b> Normally this link is emailed to you. Click to verify${email ? ' ' + esc(email) : ''} right now:</span></span>
    <a class="btn btn-primary btn-sm" style="margin-top:8px" href="${esc(url)}">Verify my email →</a>`;
  holder.appendChild(box);
  box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

async function paintAccountPanel() {
  const panel = $('#acct-panel'); if (!panel || !state.user) return;
  const tab = accountState.tab;
  if (tab === 'orders') {
    const r = await api('/orders');
    if (!r.ok) { panel.innerHTML = `<div class="alert alert-error">${icon('alert')}<span>${esc(r.data.error)}</span></div>`; return; }
    const orders = r.data.orders;
    const STEPS = { placed: 1, accepted: 2, preparing: 3, out_for_delivery: 4, ready_for_pickup: 4, delivered: 5, completed: 5 };
    const LABEL = { placed: 'Placed — waiting for kitchen', accepted: 'Accepted by kitchen', preparing: 'Being prepared', out_for_delivery: 'Out for delivery', ready_for_pickup: 'Ready for pickup', delivered: 'Delivered', completed: 'Completed', cancelled: 'Cancelled', declined: 'Declined' };
    panel.innerHTML = orders.length ? `<div class="card">${orders.map((o) => `
      <div class="list-item">
        <div class="li-main">
          <div class="li-title">${esc(o.orderNo)} <span class="status-pill st-${esc(o.status)}">${esc(LABEL[o.status] || o.status)}</span></div>
          <div class="li-sub">${esc(fmtDateTime(o.createdAt))} · ${o.type === 'dinein' ? 'Dine-in' : o.type === 'takeaway' ? 'Takeaway' : 'Delivery'} · ${o.items.map((i) => `${i.qty}× ${esc(i.name)}`).join(', ')}</div>
          ${['placed', 'accepted', 'preparing', 'out_for_delivery', 'ready_for_pickup'].includes(o.status) ? `<div class="li-sub" style="color:var(--c-primary);font-weight:500">${esc(LABEL[o.status])}${o.etaMinutes ? ` · ETA ~${o.etaMinutes} min` : ''}</div>` : ''}
        </div>
        <div style="text-align:right"><b style="font-family:var(--f-display);font-size:19px">${fmtRs(o.total)}</b><div class="li-sub">${o.paymentMethod === 'card' ? `Card ••${esc(o.paymentLast4 || '••••')}` : o.paymentMethod === 'upi' ? 'UPI' : 'Pay at restaurant'}</div></div>
      </div>`).join('')}</div>`
      : `<div class="card"><div class="empty-state">${icon('bag')}<h3>No orders yet</h3><p>Your first order will show up here with live status.</p><button class="btn btn-primary btn-sm" style="margin-top:12px" data-slide="menu">Browse the menu</button></div></div>`;
  } else if (tab === 'reservations') {
    const r = await api('/reservations');
    if (!r.ok) { panel.innerHTML = `<div class="alert alert-error">${icon('alert')}<span>${esc(r.data.error)}</span></div>`; return; }
    const list = r.data.reservations;
    panel.innerHTML = list.length ? `<div class="card">${list.map((res) => `
      <div class="list-item">
        <div class="li-main">
          <div class="li-title">${esc(res.resNo)} · Table ${esc(res.tableNo)} <span class="status-pill st-${esc(res.status)}">${esc(res.status.replace('_', ' '))}</span></div>
          <div class="li-sub">${esc(fmtDate(res.date, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }))} · ${esc(res.slotLabel)} · ${esc(res.partySize)} guests · fee ₹${esc(res.fee)} ${res.status === 'confirmed' ? '(adjusted on your bill)' : ''}</div>
          <div class="li-sub">Payment ref ${esc(res.paymentRef || '—')}${res.status === 'cancelled' ? ' · refund initiated' : ''}</div>
        </div>
        ${res.canCancel ? `<button class="btn btn-ghost btn-sm" data-cancel-resv="${res.id}" data-resno="${esc(res.resNo)}">Cancel booking</button>` : ''}
      </div>`).join('')}</div>`
      : `<div class="card"><div class="empty-state">${icon('reserve')}<h3>No reservations yet</h3><p>Book one of 26 reservable tables in 2-hour slots between 7 AM and 11 PM.</p><button class="btn btn-primary btn-sm" style="margin-top:12px" data-slide="reserve">Reserve a table</button></div></div>`;
    panel.querySelectorAll('[data-cancel-resv]').forEach((b) => b.addEventListener('click', async () => {
      const yes = await openModal({ icon: 'alert', tone: 'warn', title: `Cancel ${b.dataset.resno}?`, text: 'Cancel more than 2 hours before the slot for a full refund of the ₹100 fee. Later than that, the fee is not refundable.', okText: 'Cancel booking', cancelText: 'Keep it' });
      if (!yes) return;
      const r2 = await api(`/reservations/${b.dataset.cancelResv}/cancel`, { method: 'POST' });
      toast(r2.ok ? r2.data.message : (r2.data.error || 'Could not cancel'), r2.ok ? 'ok' : 'err', 5000);
      paintAccountPanel();
    }));
  } else {
    const u = state.user;
    panel.innerHTML = `
      <div class="grid-2">
        <div class="card">
          <h3>Your details</h3>
          <form id="profile-form" novalidate style="margin-top:10px">
            <div class="form-field"><label for="pf-name">Name</label><input id="pf-name" name="name" value="${esc(u.name)}"><div class="err" data-err="name"></div></div>
            <div class="form-field"><label for="pf-phone">Mobile</label><input id="pf-phone" name="phone" value="${esc(u.phone || '')}" inputmode="numeric"><div class="err" data-err="phone"></div></div>
            <div class="form-field"><label>Email</label><input value="${esc(u.email)}" disabled></div>
            <div id="profile-msg"></div>
            <button class="btn btn-primary" type="submit">${icon('check')} Save changes</button>
          </form>
        </div>
        <div class="card">
          <h3>Change password</h3>
          <form id="pw-form" novalidate style="margin-top:10px">
            <div class="form-field"><label for="pw-cur">Current password</label><div class="pw-wrap"><input id="pw-cur" name="current" type="password" autocomplete="current-password"><button type="button" class="pw-toggle" aria-label="Show password">${icon('eye')}</button></div><div class="err" data-err="current"></div></div>
            <div class="form-field"><label for="pw-new">New password</label><div class="pw-wrap"><input id="pw-new" name="next" type="password" autocomplete="new-password"><button type="button" class="pw-toggle" aria-label="Show password">${icon('eye')}</button></div><div class="err" data-err="next"></div></div>
            <div id="pw-msg"></div>
            <button class="btn btn-primary" type="submit">${icon('shield')} Update password</button>
          </form>
          ${u.role !== 'admin' ? `<div class="divider-dot" style="margin:18px 0 12px">Danger zone</div>
          <button class="btn btn-ghost btn-sm" id="delete-acct" style="color:var(--c-red);border-color:color-mix(in srgb,var(--c-red) 40%,transparent)">${icon('del')} Delete my account</button>` : ''}
        </div>
      </div>`;
    bindPasswordToggles(panel);
    $('#profile-form').addEventListener('submit', async (e) => {
      e.preventDefault(); const f = e.target; clearErrors(f);
      const g = (n) => { const el = f.elements.namedItem(n); return el ? el.value : ''; };
      const r = await api('/auth/me', { method: 'PATCH', body: { name: g('name').trim(), phone: g('phone').trim() || undefined } });
      if (!r.ok) { formAlert($('#profile-msg'), r.data.error, 'error'); return; }
      state.user = r.data.user; formAlert($('#profile-msg'), 'Saved.', 'success'); renderChrome();
    });
    $('#pw-form').addEventListener('submit', async (e) => {
      e.preventDefault(); const f = e.target; clearErrors(f);
      const r = await api('/auth/change-password', { method: 'POST', body: { current: f.current.value, next: f.next.value } });
      if (!r.ok) { formAlert($('#pw-msg'), r.data.error, 'error'); return; }
      f.reset(); formAlert($('#pw-msg'), 'Password updated. Other devices have been signed out.', 'success');
    });
    $('#delete-acct')?.addEventListener('click', async () => {
      const ok = await openModal({ icon: 'alert', tone: 'warn', title: 'Delete your account?', text: 'This removes your profile, sessions and personal details. Past orders stay anonymised for accounting. This cannot be undone.', okText: 'Continue', cancelText: 'Cancel' });
      if (!ok) return;
      const m = document.createElement('div'); m.className = 'modal-backdrop open';
      m.innerHTML = `<div class="modal" role="dialog" aria-modal="true" style="text-align:left">
        <h3 style="font-size:24px">Confirm with your password</h3>
        <div class="form-field" style="margin-top:12px"><label for="da-pw">Password</label><div class="pw-wrap"><input id="da-pw" type="password" autocomplete="current-password"><button type="button" class="pw-toggle" aria-label="Show password">${icon('eye')}</button></div></div>
        <div class="alert alert-error" id="da-err" hidden></div>
        <div style="display:flex;gap:8px;justify-content:flex-end"><button class="btn btn-ghost" data-da-x>Cancel</button><button class="btn btn-danger" data-da-go>Delete account</button></div></div>`;
      document.body.appendChild(m); bindPasswordToggles(m);
      m.addEventListener('click', (e) => { if (e.target === m || e.target.closest('[data-da-x]')) m.remove(); });
      m.querySelector('[data-da-go]').addEventListener('click', async () => {
        const r = await api('/auth/me', { method: 'DELETE', body: { password: m.querySelector('#da-pw').value } });
        if (!r.ok) { const el = m.querySelector('#da-err'); el.hidden = false; el.innerHTML = `${icon('alert')}<span>${esc(r.data.error)}</span>`; return; }
        m.remove(); state.user = null; toast('Account deleted'); renderAccount(); renderChrome();
      });
    });
  }
}

/* ───────────── REVIEWS ───────────── */
function renderReviews() {
  const el = $('#slide-reviews .slide-inner');
  const { reviews, summary } = state.reviews;
  const site = state.site?.google || {};
  const dist = summary.dist || [0, 0, 0, 0, 0];
  const maxD = Math.max(1, ...dist);
  el.innerHTML = `
    <div class="sec-head">
      <div><span class="eyebrow">Reviews</span><h2>What guests say <em>after the last filter coffee</em></h2>
      <p class="lead">Ratings shown on Google Maps for Kaadhale: <b>${esc(site.rating)}★</b> from ${esc(site.count)} reviews. Below are reviews left directly on this website — they are published after a quick check, and we never edit or delete honest feedback.</p></div>
    </div>
    <div class="card" style="margin-bottom:18px">
      <div class="rev-summary" style="margin-bottom:0">
        <div class="rev-score">
          <b>${esc(site.rating || '—')}</b>
          <div class="stars" aria-hidden="true">★★★★★</div>
          <span>Google Maps rating<br>${esc(site.count || '')} reviews</span>
        </div>
        <div>
          <p style="font-size:14px;color:var(--c-ink-2);margin-bottom:12px">“${esc(site.summary || '')}”</p>
          <p class="hint" style="font-size:12px">${esc(site.note || '')}</p>
        </div>
      </div>
    </div>
    <div class="grid-2" style="align-items:start;grid-template-columns:minmax(0,.9fr) minmax(0,1.3fr)">
      <div class="card">
        <h3>Been here? Tell the world</h3>
        <p class="hint" style="margin-bottom:12px">${summary.count ? `Average from ${summary.count} review${summary.count > 1 ? 's' : ''} on this site: <b>${esc(summary.average)}★</b>` : 'No website reviews yet — be the first.'}</p>
        <div id="review-msg" aria-live="polite"></div>
        <form id="review-form" novalidate>
          ${!state.user ? `<div class="form-field"><label for="rv-name">Your name <span class="req">*</span></label><input id="rv-name" name="name" autocomplete="name"><div class="err" data-err="name"></div></div>` : ''}
          <div class="form-field"><label id="stars-label">Your rating <span class="req">*</span></label>
            <div class="star-input" role="radiogroup" aria-labelledby="stars-label">
              ${[5, 4, 3, 2, 1].map((n) => `<input type="radio" id="st${n}" name="rating" value="${n}"><label for="st${n}" title="${n} star${n > 1 ? 's' : ''}">★<span class="sr-only">${n} star${n > 1 ? 's' : ''}</span></label>`).join('')}
            </div><div class="err" data-err="rating"></div></div>
          <div class="form-field"><label for="rv-title">Headline (optional)</label><input id="rv-title" name="title" maxlength="90" placeholder="e.g. Best ghee podi dosa in Secunderabad"></div>
          <div class="form-field"><label for="rv-body">Your review <span class="req">*</span></label><textarea id="rv-body" name="body" maxlength="1200" placeholder="What did you eat? How was the service and the room?"></textarea><div class="err" data-err="body"></div></div>
          <label class="checkbox" style="margin-bottom:12px"><input type="checkbox" name="consent"> <span>This is my own honest review of a visit to Kaadhale. I understand it will be published with my first name and checked before going live. <span class="req">*</span></span></label>
          <div class="err" data-err="consent" style="margin:-8px 0 10px"></div>
          <button class="btn btn-primary btn-block" type="submit" data-busy-text="Submitting…">${icon('star')} Submit review</button>
        </form>
      </div>
      <div>
        ${reviews.length ? `<div class="rev-grid">${reviews.map(revCard).join('')}</div>` : `<div class="card"><div class="empty-state">${icon('reviews')}<h3>No reviews on the site yet</h3><p>Reviews left here appear after a quick moderation check. Google Maps already has ${esc(site.count || 'thousands of')} reviews — see the rating above.</p></div></div>`}
      </div>
    </div>
    ${footerHTML()}`;
  $('#review-form').addEventListener('submit', async (e) => {
    e.preventDefault(); const f = e.target; clearErrors(f); formAlert($('#review-msg'), '');
    const rating = Number(f.elements.namedItem('rating')?.value || 0);
    const body = f.elements.namedItem('body').value.trim();
    const titleEl = f.elements.namedItem('title');
    const title = titleEl ? titleEl.value.trim() : '';
    const nameEl = f.elements.namedItem('name');
    const name = nameEl ? nameEl.value.trim() : '';
    const consent = f.elements.namedItem('consent').checked;
    let bad = false;
    if (!state.user && name.length < 2) { showError(f, 'name', 'Please tell us your name (or sign in).'); bad = true; }
    if (!rating) { f.querySelector('[data-err="rating"]').textContent = 'Pick a star rating.'; bad = true; }
    if (body.length < 10) { showError(f, 'body', 'Please write at least 10 characters.'); bad = true; }
    if (!consent) { f.querySelector('[data-err="consent"]').textContent = 'Please tick the box to continue.'; bad = true; }
    if (bad) return;
    const btn = f.querySelector('button[type="submit"]'); busy(btn, true);
    const r = await api('/reviews', { method: 'POST', body: { rating, title, body, name: state.user ? undefined : name, consent: true } });
    busy(btn, false);
    if (!r.ok) { formAlert($('#review-msg'), r.data.error || 'Could not submit the review.', 'error'); return; }
    f.reset(); formAlert($('#review-msg'), r.data.message, 'success');
  });
}
const revCard = (r) => `
  <article class="rev-card reveal">
    <div class="rc-top">
      <div class="rc-who"><div class="rc-ava" aria-hidden="true">${esc((r.author_name || '?').charAt(0).toUpperCase())}</div>
        <div><div class="rc-name">${esc(r.author_name)}</div><div class="rc-date">${esc(fmtDate(r.created_at))}</div></div></div>
      <div class="stars" aria-label="${esc(r.rating)} out of 5 stars">${stars(r.rating)}</div>
    </div>
    ${r.title ? `<h4>${esc(r.title)}</h4>` : ''}
    <p>${esc(r.body)}</p>
    ${r.admin_reply ? `<div class="rev-reply"><b>Kaadhale replied:</b> ${esc(r.admin_reply)}</div>` : ''}
  </article>`;

/* ───────────── ABOUT ───────────── */
function renderAbout() {
  const el = $('#slide-about .slide-inner');
  const a = state.site; if (!a) return;
  const c = a.contact;
  el.innerHTML = `
    <div class="sec-head">
      <div><span class="eyebrow">About us</span><h2>${highlight(a.about.heading.replace(/^A little /, 'A little ')).replace('South Indian', '<em>South Indian</em>')}</h2></div>
    </div>
    <div class="about-grid">
      <div class="about-copy">
        <p>${esc(a.about.body1)}</p>
        <p>${esc(a.about.body2)}</p>
        <p>${esc(a.about.body3)}</p>
        <div class="hero-cta" style="margin-top:18px">
          <button class="btn btn-primary" data-slide="menu">${icon('menu')} Explore Menu</button>
          <button class="btn btn-ghost" data-slide="reserve">${icon('reserve')} Reserve a table</button>
        </div>
      </div>
      <div class="about-gallery">
        <figure class="wide"><img src="img/menu/thali.jpg" alt="A South Indian vegetarian thali on a banana leaf" loading="lazy"><figcaption>Thali &amp; meals</figcaption></figure>
        <figure><img src="img/menu/dosa-ghee.jpg" alt="Ghee roast dosa with sambar and chutneys" loading="lazy"><figcaption>The tawa</figcaption></figure>
        <figure><img src="img/menu/idli.jpg" alt="Soft ghee idlis with sambar and three chutneys" loading="lazy"><figcaption>The steam</figcaption></figure>
      </div>
    </div>

    <div class="divider-dot">Real photos of the room</div>
    <div class="about-gallery" style="grid-template-columns:1fr 1fr;margin-bottom:26px">
      <figure><img src="img/interior-1.png" alt="The Window Hall at Kaadhale — banquette seating and neon-lit ceiling beams" loading="lazy" style="height:230px"><figcaption>Window Hall</figcaption></figure>
      <figure><img src="img/interior-2.png" alt="The Central Hall at Kaadhale — terrazzo floor, cane chairs and cream ceiling" loading="lazy" style="height:230px"><figcaption>Central Hall</figcaption></figure>
    </div>

    <div class="divider-dot">Find us on Sarojini Devi Road</div>
    <div class="about-grid" style="grid-template-columns:minmax(0,1.15fr) minmax(0,.85fr)">
      <div class="map-card">${animatedMap()}
        <div class="map-pin-label"><b>Kaadhale — Pure Vegetarian</b>${esc(c.addressLine1)}<br>${esc(c.addressLine2)}</div>
        <a class="btn btn-primary btn-sm map-cta" href="${esc(c.mapsUrl)}" target="_blank" rel="noopener">${icon('pin')} Open in Google Maps</a>
      </div>
      <div>
        <div class="info-tiles">
          <div class="info-tile">${icon('pin')}<b>Address</b><span>${esc(c.addressLine1)}, ${esc(c.addressLine2)}</span></div>
          <div class="info-tile">${icon('clock')}<b>Hours</b><span>${esc(c.hours[0]?.time || '7 AM – 11 PM')}, every day</span></div>
          <div class="info-tile">${icon('pin2')}<b>Plus code</b><span>${esc(c.plusCode)}</span></div>
          <div class="info-tile">${icon('phone')}<b>Phone</b><span><a href="tel:${esc(c.phoneRaw)}">${esc(c.phone)}</a></span></div>
        </div>
        <div class="alert alert-info" style="margin-top:14px">${icon('info')}<span>Free parking lot and street parking · wheelchair-accessible seating · Wi-Fi · family friendly · LGBTQ+ friendly</span></div>
      </div>
    </div>

    <div class="divider-dot">Good to know</div>
    <div class="faq">
      ${(a.faqs || []).map((f) => `<details><summary>${esc(f.q)}</summary><div class="faq-body">${esc(f.a)}</div></details>`).join('')}
    </div>
    ${footerHTML()}`;
}

/** Animated stylised map of the restaurant location (SVG, no external tiles). */
function animatedMap() {
  return `
  <svg class="map" viewBox="0 0 800 460" preserveAspectRatio="xMidYMid slice" role="img" aria-label="Stylised map showing Kaadhale opposite Clock Tower on Sarojini Devi Road, Secunderabad">
    <defs>
      <linearGradient id="mapbg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f2e3cb"/><stop offset="1" stop-color="#e2c9a4"/></linearGradient>
      <pattern id="blocks" width="60" height="60" patternUnits="userSpaceOnUse"><rect width="60" height="60" fill="none"/><path d="M0 30h60M30 0v60" stroke="rgba(120,72,28,.09)" stroke-width="1"/></pattern>
    </defs>
    <rect width="800" height="460" fill="url(#mapbg)"/>
    <rect width="800" height="460" fill="url(#blocks)"/>
    <!-- park -->
    <ellipse cx="650" cy="95" rx="120" ry="62" fill="#b9cf9a" opacity=".75"/>
    <text x="650" y="99" text-anchor="middle" font-size="12" fill="#4b6a35" font-family="Jost, sans-serif">Clock Tower Park</text>
    <!-- lake / maidan hint -->
    <ellipse cx="120" cy="392" rx="135" ry="55" fill="#a8c8cf" opacity=".7"/>
    <text x="120" y="396" text-anchor="middle" font-size="12" fill="#37606b" font-family="Jost, sans-serif">Secunderabad Lake side</text>
    <!-- roads -->
    <path d="M-10 250 C 180 232, 360 262, 810 226" stroke="#fff7ea" stroke-width="34" fill="none" stroke-linecap="round"/>
    <path d="M-10 250 C 180 232, 360 262, 810 226" stroke="#d8b98c" stroke-width="2.5" fill="none" stroke-dasharray="14 12"/>
    <path d="M420 -10 C 432 140, 415 330, 452 470" stroke="#fff7ea" stroke-width="40" fill="none" stroke-linecap="round"/>
    <path d="M420 -10 C 432 140, 415 330, 452 470" stroke="#d8b98c" stroke-width="2.5" fill="none" stroke-dasharray="14 12"/>
    <path d="M70 470 C 130 360, 250 300, 420 252" stroke="#f3e4cc" stroke-width="20" fill="none"/>
    <path d="M560 230 C 640 200, 700 160, 790 130" stroke="#f3e4cc" stroke-width="16" fill="none"/>
    <text x="250" y="245" font-size="13" fill="#7a5a34" font-family="Jost, sans-serif" font-style="italic" transform="rotate(-4 250 245)">Sarojini Devi Road</text>
    <text x="438" y="352" font-size="13" fill="#7a5a34" font-family="Jost, sans-serif" font-style="italic" transform="rotate(84 438 352)">Station Road</text>
    <!-- buildings blocks -->
    <g fill="#e9d4b4" stroke="#c9a172" stroke-width="1.2">
      <rect x="180" y="90" width="70" height="46" rx="5"/><rect x="270" y="70" width="52" height="60" rx="5"/>
      <rect x="520" y="286" width="84" height="52" rx="5"/><rect x="628" y="300" width="60" height="44" rx="5"/>
      <rect x="240" y="330" width="66" height="48" rx="5"/><rect x="86" y="120" width="64" height="50" rx="5"/>
    </g>
    <!-- Clock Tower icon -->
    <g>
      <rect x="646" y="66" width="26" height="70" rx="3" fill="#b98a52"/>
      <polygon points="646,66 659,40 672,66" fill="#a06a3a"/>
      <circle cx="659" cy="88" r="9" fill="#fff7ea"/>
      <line x1="659" y1="88" x2="659" y2="82" stroke="#6b3f24" stroke-width="2" stroke-linecap="round"/>
      <line x1="659" y1="88" x2="664" y2="90" stroke="#6b3f24" stroke-width="2" stroke-linecap="round"/>
      <text x="659" y="156" text-anchor="middle" font-size="12" font-weight="600" fill="#6b3f24" font-family="Jost, sans-serif">Clock Tower</text>
    </g>
    <!-- animated route from station (bottom) to restaurant -->
    <path id="route" d="M452 462 C 448 380, 432 330, 430 262 C 430 248, 432 244, 436 240" stroke="#c8531c" stroke-width="4.5" fill="none" stroke-linecap="round" class="map-route"/>
    <circle r="5" fill="#c8531c"><animateMotion dur="3.4s" repeatCount="indefinite" path="M452 462 C 448 380, 432 330, 430 262 C 430 248, 432 244, 436 240"/></circle>
    <!-- Kaadhale pin -->
    <g transform="translate(380 200)">
      <circle cx="0" cy="0" r="16" fill="#c8531c" opacity=".35" class="map-pulse"/>
      <path d="M0 22 C -18 0 -22 -10 -22 -18 A 22 22 0 1 1 22 -18 C 22 -10 18 0 0 22 Z" fill="#c8531c" stroke="#fff7ea" stroke-width="3"/>
      <circle cx="0" cy="-18" r="8" fill="#fff7ea"/>
      <text x="0" y="52" text-anchor="middle" font-size="14" font-weight="700" fill="#6b3f24" font-family="Cormorant Garamond, Georgia, serif" letter-spacing="1">KAADHALE</text>
      <text x="0" y="66" text-anchor="middle" font-size="10.5" fill="#7a5a34" font-family="Jost, sans-serif">opp. Clock Tower</text>
    </g>
    <!-- compass -->
    <g transform="translate(742 396)" opacity=".85">
      <circle r="22" fill="#fff7ea" stroke="#c9a172"/>
      <path d="M0 -14 L5 2 L0 -2 L-5 2 Z" fill="#c8531c"/>
      <text x="0" y="-26" text-anchor="middle" font-size="10" fill="#7a5a34" font-family="Jost, sans-serif">N</text>
    </g>
  </svg>`;
}

/* ───────────── CONTACT ───────────── */
function renderContact() {
  const el = $('#slide-contact .slide-inner');
  const c = state.site.contact;
  el.innerHTML = `
    <div class="sec-head">
      <div><span class="eyebrow">Contact us</span><h2>Say <em>hello</em> — or book us for your next celebration</h2>
      <p class="lead">Walk in, call, or leave a message below. We reply within one working day. For same-day orders, calling is fastest.</p></div>
    </div>
    <div class="grid-2" style="align-items:start">
      <div class="card">
        <h3>Send a message</h3>
        <div id="contact-msg" aria-live="polite" style="margin-top:8px"></div>
        <form id="contact-form" novalidate style="margin-top:8px">
          <div class="form-row">
            <div class="form-field"><label for="cm-name">Your name <span class="req">*</span></label><input id="cm-name" name="name" autocomplete="name"><div class="err" data-err="name"></div></div>
            <div class="form-field"><label for="cm-email">Email <span class="req">*</span></label><input id="cm-email" name="email" type="email" autocomplete="email"><div class="err" data-err="email"></div></div>
          </div>
          <div class="form-row">
            <div class="form-field"><label for="cm-phone">Mobile (optional)</label><input id="cm-phone" name="phone" type="tel" inputmode="numeric"><div class="err" data-err="phone"></div></div>
            <div class="form-field"><label for="cm-subject">Subject <span class="req">*</span></label>
              <select id="cm-subject" name="subject">
                <option value="">Choose…</option>
                <option>General enquiry</option><option>Event / large group booking</option><option>Catering</option>
                <option>Feedback</option><option>An order or refund</option><option>Careers</option><option>Other</option>
              </select><div class="err" data-err="subject"></div></div>
          </div>
          <div class="form-field"><label for="cm-body">Message <span class="req">*</span></label><textarea id="cm-body" name="body" maxlength="2000" placeholder="Tell us a little about what you need…"></textarea><div class="err" data-err="body"></div></div>
          <label class="checkbox" style="margin-bottom:12px"><input type="checkbox" name="consent"> <span>I agree that Kaadhale may use my details to reply to this message, as described in the <button type="button" class="link" data-slide="legal" data-tab="privacy">Privacy Policy</button>. <span class="req">*</span></span></label>
          <div class="err" data-err="consent" style="margin:-8px 0 10px"></div>
          <button class="btn btn-primary btn-lg" type="submit" data-busy-text="Sending…">${icon('mail')} Send message</button>
        </form>
      </div>
      <div style="display:flex;flex-direction:column;gap:14px">
        <div class="card">
          <h3>Reach us directly</h3>
          <div class="info-tiles" style="margin-top:12px">
            <div class="info-tile">${icon('phone')}<b>Phone</b><span><a href="tel:${esc(c.phoneRaw)}">${esc(c.phone)}</a></span> <button class="copy-btn" data-copy="${esc(c.phone)}" aria-label="Copy phone number">${icon('copy')}</button></div>
            <div class="info-tile">${icon('mail')}<b>Email</b><span><a href="mailto:${esc(c.email)}">${esc(c.email)}</a></span> <button class="copy-btn" data-copy="${esc(c.email)}" aria-label="Copy email address">${icon('copy')}</button></div>
            <div class="info-tile">${icon('pin')}<b>Address</b><span>${esc(c.addressLine1)}, ${esc(c.addressLine2)}</span> <button class="copy-btn" data-copy="${esc(c.addressLine1 + ', ' + c.addressLine2)}" aria-label="Copy address">${icon('copy')}</button></div>
            <div class="info-tile">${icon('pin2')}<b>Plus code</b><span>${esc(c.plusCode)}</span></div>
          </div>
        </div>
        <div class="card">
          <h3>Opening hours</h3>
          <div style="margin-top:8px">
            ${(c.hours || []).map((h) => `<div class="sum-row"><span>${esc(h.days)}</span><span>${esc(h.time)}</span></div>`).join('')}
          </div>
          <div class="alert alert-info" style="margin:12px 0 0">${icon('info')}<span>Kitchen takes last orders at 10:30 PM. Tables are held 15 minutes past reservation time.</span></div>
        </div>
        <div class="card" style="background:linear-gradient(135deg, var(--c-primary-soft), var(--c-panel))">
          <h3>Planning a celebration?</h3>
          <p class="hint" style="margin:4px 0 12px">Private dining room for 8–10, catering, and large-group thali bookings available. Choose “Event / large group booking” in the form.</p>
          <button class="btn btn-primary btn-sm" data-slide="reserve">${icon('reserve')} Book a table instead</button>
        </div>
      </div>
    </div>
    ${footerHTML()}`;

  el.querySelectorAll('[data-copy]').forEach((b) => b.addEventListener('click', () => copyText(b.dataset.copy, b)));
  $('#contact-form').addEventListener('submit', async (e) => {
    e.preventDefault(); const f = e.target; clearErrors(f); formAlert($('#contact-msg'), '');
    const g = (n) => { const el = f.elements.namedItem(n); return el ? el.value : ''; };
    const name = g('name').trim(), email = g('email').trim(), phone = g('phone').trim(), subject = g('subject'), body = g('body').trim(), consent = !!f.elements.namedItem('consent').checked;
    let bad = false;
    if (name.length < 2) { showError(f, 'name', 'Please enter your name.'); bad = true; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { showError(f, 'email', 'Enter a valid email address.'); bad = true; }
    if (phone && !/^[6-9]\d{9}$/.test(phone.replace(/\D/g, ''))) { showError(f, 'phone', 'Enter a 10-digit mobile number, or leave blank.'); bad = true; }
    if (!subject) { showError(f, 'subject', 'Choose a subject.'); bad = true; }
    if (body.length < 10) { showError(f, 'body', 'Please write at least a line or two.'); bad = true; }
    if (!consent) { f.querySelector('[data-err="consent"]').textContent = 'Please tick the consent box.'; bad = true; }
    if (bad) return;
    const btn = f.querySelector('button[type="submit"]'); busy(btn, true);
    const r = await api('/contact', { method: 'POST', body: { name, email, phone: phone || undefined, subject, body, consent: true } });
    busy(btn, false);
    if (!r.ok) { formAlert($('#contact-msg'), r.data.error || 'Could not send. Please try again.', 'error'); return; }
    f.reset(); formAlert($('#contact-msg'), r.data.message, 'success');
    toast('Message sent — thank you!');
  });
}

/* ───────────── LEGAL ───────────── */
const LEGAL_TABS = [['terms', 'Terms & Conditions'], ['privacy', 'Privacy Policy'], ['refund', 'Refund Policy'], ['cookies', 'Cookie Policy']];
const legalState = { tab: 'terms' };
function renderLegal() {
  const el = $('#slide-legal .slide-inner');
  const p = state.site.policies;
  const doc = p[legalState.tab] || '';
  const [heading, ...rest] = doc.split('\n');
  el.innerHTML = `
    <div class="legal-wrap">
      <div class="sec-head"><div><span class="eyebrow">Policies</span><h2>The fine print, <em>in plain words</em></h2></div></div>
      <div class="legal-tabs" role="tablist" aria-label="Policies">
        ${LEGAL_TABS.map(([id, label]) => `<button role="tab" aria-selected="${legalState.tab === id}" data-legal="${id}">${label}</button>`).join('')}
      </div>
      <div class="legal-meta">
        <span class="chip">${icon('clock')} Last updated: ${esc(fmtDate(p.updated))}</span>
        <button class="btn btn-ghost btn-sm" id="legal-print">${icon('print')} Print this page</button>
        <button class="btn btn-ghost btn-sm" id="legal-copy">${icon('copy')} Copy text</button>
      </div>
      <div class="legal-doc"><h1>${esc(heading)}</h1>${esc(rest.join('\n').trim())}</div>
      <div class="alert alert-info" style="margin-top:18px">${icon('shield')}<span><b>DPDP Act (India) summary:</b> you can ask for a copy of your data, correct it, or have it erased by writing to <a class="link" href="mailto:${esc(state.site.contact.email)}">${esc(state.site.contact.email)}</a>. We reply within 30 days. This site stores no advertising cookies and loads no third-party trackers.</span></div>
      ${footerHTML()}
    </div>`;
  el.querySelectorAll('[data-legal]').forEach((b) => b.addEventListener('click', () => { legalState.tab = b.dataset.legal; renderLegal(); }));
  $('#legal-print').addEventListener('click', () => window.print());
  $('#legal-copy').addEventListener('click', (e) => copyText($('.legal-doc', el).innerText, e.currentTarget));
}

/* swap slides instantly (no slide transition) — used behind the falling glass */
function swapSlide(id) {
  document.documentElement.classList.add('shx');
  showSlide(id);
  requestAnimationFrame(() => requestAnimationFrame(() => document.documentElement.classList.remove('shx')));
}

/* still frame of the 3D tour for the CTA shatter snapshot (draws first, then reads) */
function captureTour() {
  const t = state.tour;
  if (!t || !t.renderer) return null;
  try {
    (t.syncPose || t.renderOnce).call(t);   // draw the current pose first, then read it
    return t.renderer.domElement.toDataURL('image/jpeg', 0.85);
  } catch (_) { return null; }
}

/* ═══════════════════════════ global bindings ═══════════════════════════ */
function bindGlobal() {
  // slide navigation (delegated)
  document.addEventListener('click', (e) => {
    const nav = e.target.closest('[data-slide]:not(.slide)');   // .slide sections carry data-slide too — ignore clicks on the section itself
    if (nav) {
      e.preventDefault();
      const tab = nav.dataset.tab;
      if (tab) { legalState.tab = tab; renderLegal(); }
      const go = () => showSlide(nav.dataset.slide);
      const isMenuCta = nav.dataset.slide === 'menu' && state.slide === 'home' && (nav.classList.contains('btn-primary') || !!nav.closest('.hero-cta'));
      if (isMenuCta) {
        // main CTA: break the visible page from the exact click point, menu swaps in behind
        const r = nav.getBoundingClientRect();
        const viaKey = e.detail === 0 || (e.clientX === 0 && e.clientY === 0);
        const x = viaKey ? r.left + r.width / 2 : e.clientX;
        const y = viaKey ? r.top + r.height / 2 : e.clientY;
        shatterTo({ x, y, captureCanvas: captureTour, swap: () => swapSlide('menu') });
        return;
      }
      go();
      const goto = nav.dataset.goto;
      if (goto === 'verify') $('#verify-banner')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    if (e.target.closest('[data-cookie-reset]')) { store.del('kdl_consent'); location.hash = '#home'; setTimeout(() => $('#cookie-banner').classList.add('show'), 400); }
  });

  // mobile menu
  $('#menu-btn').addEventListener('click', () => {
    const open = document.body.classList.toggle('menu-open');
    $('#menu-btn').setAttribute('aria-expanded', open ? 'true' : 'false');
  });
  $('#nav-scrim').addEventListener('click', () => document.body.classList.remove('menu-open'));

  // topbar buttons
  $('#account-btn').addEventListener('click', () => { showSlide('account'); });
  $('#theme-toggle').addEventListener('click', () => {
    const next = document.documentElement.dataset.mode === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.mode = next;
    store.set('kdl_mode', next);
    $('#theme-toggle').innerHTML = next === 'dark' ? icon('sun') : icon('moon');
    toast(next === 'dark' ? 'Dark mode on' : 'Light mode on', 'ok', 1600);
  });
  $('#veg-badge').addEventListener('click', () => toast('Yes — our kitchen is 100% pure vegetarian.', 'ok', 2400));

  // rail extras
  $('#rail-admin').addEventListener('click', () => {
    if (state.user?.role === 'admin') location.href = '/admin.html';
    else if (state.user) toast('This account is not an admin account.', 'err');
    else { toast('Sign in with the admin email to open the admin panel.'); showSlide('account'); }
  });
  $('#rail-print').addEventListener('click', () => window.print());

  // floating contact + back to top
  const pop = $('#contact-pop'), fbtn = $('#fab-contact');
  fbtn.addEventListener('click', () => { const o = pop.classList.toggle('open'); fbtn.setAttribute('aria-expanded', o ? 'true' : 'false'); track('section', { section: 'contact_fab' }); });
  document.addEventListener('click', (e) => { if (!e.target.closest('#contact-pop') && !e.target.closest('#fab-contact')) { pop.classList.remove('open'); fbtn.setAttribute('aria-expanded', 'false'); } });
  const fabTop = $('#fab-top');
  $('#deck').addEventListener('scroll', () => { fabTop.classList.toggle('show', $('#deck').scrollTop > 240); }, { passive: true });
  fabTop.addEventListener('click', () => { const active = $('.slide.active'); active?.scrollTo({ top: 0, behavior: 'smooth' }); });
  // per-slide scroll progress + top button visibility
  $$('.slide').forEach((s) => s.addEventListener('scroll', () => {
    if (!s.classList.contains('active')) return;
    const max = s.scrollHeight - s.clientHeight;
    $('.scroll-progress').style.width = max > 0 ? (s.scrollTop / max * 100) + '%' : '0%';
    fabTop.classList.toggle('show', s.scrollTop > 240);
  }, { passive: true }));

  // keyboard shortcuts
  document.addEventListener('keydown', (e) => {
    const tag = (e.target.tagName || '').toLowerCase();
    const typing = tag === 'input' || tag === 'textarea' || tag === 'select';
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openSearch(); }
    if (e.key === 'Escape') { closeSearch(); document.body.classList.remove('menu-open'); }
    if (!typing && e.key === '/' ) { e.preventDefault(); openSearch(); }
  });
  window.addEventListener('popstate', () => { const id = (location.hash || '#home').slice(1); if (NAV.some((n) => n.id === id)) showSlide(id, { push: false }); });
  window.addEventListener('hashchange', () => { const id = (location.hash || '#home').slice(1); if (NAV.some((n) => n.id === id) && id !== state.slide) showSlide(id, { push: false }); });

  // search
  $('#search-open').addEventListener('click', openSearch);
  $('#search-overlay').addEventListener('click', (e) => { if (e.target === $('#search-overlay')) closeSearch(); });
  $('#search-input').addEventListener('input', debounce(() => runSearch($('#search-input').value), 120));
  $('#search-input').addEventListener('keydown', (e) => {
    const items = $$('#search-results a, #search-results button');
    if (!items.length) return;
    const cur = items.findIndex((x) => x.classList.contains('hl'));
    if (e.key === 'ArrowDown') { e.preventDefault(); items[Math.max(0, cur)]?.classList.remove('hl'); items[Math.min(items.length - 1, cur + 1)].classList.add('hl'); items[Math.min(items.length - 1, cur + 1)].scrollIntoView({ block: 'nearest' }); }
    if (e.key === 'ArrowUp') { e.preventDefault(); items[Math.max(0, cur)]?.classList.remove('hl'); items[Math.max(0, cur - 1)].classList.add('hl'); items[Math.max(0, cur - 1)].scrollIntoView({ block: 'nearest' }); }
    if (e.key === 'Enter') { e.preventDefault(); (items[cur] || items[0]).click(); }
  });

  // cookie banner
  if (!store.get('kdl_consent', null)) setTimeout(() => $('#cookie-banner').classList.add('show'), 1600);
  $('#cookie-all').addEventListener('click', () => { store.set('kdl_consent', 'all'); $('#cookie-banner').classList.remove('show'); track('pageview', { page: '#/' + state.slide }); toast('Thanks — analytics on. You can change this any time from the footer.'); });
  $('#cookie-essential').addEventListener('click', () => { store.set('kdl_consent', 'essential'); $('#cookie-banner').classList.remove('show'); toast('Essential cookies only'); });

  // cart events
  document.addEventListener('cart:change', updateCartBadge);

  // CSP-safe image fallback: swap broken photos for their category tile (error events don't bubble → capture phase)
  document.addEventListener('error', (e) => {
    const img = e.target;
    if (!img || img.tagName !== 'IMG') return;
    if (img.dataset.tile && img.src.indexOf(encodeURI(img.dataset.tile).replace(/%2F/g, '/')) === -1 && img.getAttribute('src') !== img.dataset.tile) {
      img.dataset.photo = '0';
      img.src = img.dataset.tile;
      img.alt = '';
    } else if (!img.dataset.tried) {
      img.dataset.tried = '1';
      img.style.visibility = 'hidden';
    }
  }, true);

  // apply admin-defined theme from server content (unless user stored a local override)
  if (state.site?.theme && !store.get('kdl_site_theme', null)) document.documentElement.dataset.theme = state.site.theme;
  if (state.site?.theme) document.documentElement.dataset.theme = store.get('kdl_site_theme', null) || state.site.theme;
}

/* ── search ── */
function openSearch() { $('#search-overlay').classList.add('open'); setTimeout(() => $('#search-input').focus(), 60); runSearch($('#search-input').value || ''); }
function closeSearch() { $('#search-overlay').classList.remove('open'); }
function runSearch(q) {
  const out = $('#search-results');
  const query = (q || '').trim().toLowerCase();
  const rows = [];
  // sections
  NAV.forEach((n) => { if (!query || n.label.toLowerCase().includes(query)) rows.push({ kind: 'page', label: n.label, sub: 'Section', ic: n.icon, go: () => { showSlide(n.id); closeSearch(); } }); });
  // dishes
  const dishes = state.menu.items.filter((i) => !query || (i.name + ' ' + i.description).toLowerCase().includes(query)).slice(0, 8);
  dishes.forEach((d) => rows.push({ kind: 'dish', label: d.name, sub: fmtRs(d.price) + ' · ' + (state.menu.categories.find((c) => c.slug === d.category)?.name || ''), ic: state.menu.categories.find((c) => c.slug === d.category)?.glyph || 'spoon', price: fmtRs(d.price), go: () => { closeSearch(); showSlide('menu'); menuState.q = d.name; menuState.cat = ''; renderMenu(); } }));
  // policies
  if (query) LEGAL_TABS.forEach(([id, label]) => { if (label.toLowerCase().includes(query) || (state.site.policies[id] || '').toLowerCase().includes(query)) rows.push({ kind: 'legal', label, sub: 'Policy document', ic: 'legal', go: () => { legalState.tab = id; renderLegal(); showSlide('legal'); closeSearch(); } }); });
  if (!rows.length) { out.innerHTML = `<div class="empty-state" style="padding:30px"><p>No results for “${esc(q)}”. Try “dosa”, “reserve”, “refund”…</p></div>`; return; }
  out.innerHTML = rows.map((r, i) => `<button type="button" data-sr="${i}" class="${i === 0 ? 'hl' : ''}"><span class="sr-ico">${icon(r.ic)}</span><span><b>${esc(r.label)}</b><small>${esc(r.sub)}</small></span>${r.price ? `<span class="sr-price">${esc(r.price)}</span>` : ''}</button>`).join('');
  $$('#search-results [data-sr]').forEach((b) => b.addEventListener('click', () => rows[Number(b.dataset.sr)].go()));
  if (query) track('search', { section: 'search', meta: { q: q.slice(0, 40) } });
}

/* ═══════════════════════════ go ═══════════════════════════ */
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();
