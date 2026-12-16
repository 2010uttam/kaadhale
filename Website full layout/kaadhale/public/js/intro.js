/* KAADHALE — opening sequence + glass-shatter page transition.
 *
 * Opening (every fresh page load):
 *   1. a frosted glass pane covers the site — it cracks and shatters on its own
 *      a moment after load (tap sooner to break it from that exact point)
 *   2. the impact point cracks outward (~0.3 s), then the pane breaks into 30–45
 *      irregular glass shards (Voronoi cells, not a grid) that fall, spin in 3D,
 *      catch a white edge highlight and fade (~1.2 s)
 *   3. the Kaadhale logo is revealed behind the falling glass with an entrance
 *      animation (logo → Telugu → tagline → "100% Pure Veg" text) — no veg
 *      square logo, just words
 *   4. the logo stage then dissolves into the landing (home) slide, which
 *      already carries ONE "Explore Menu" button and the walkable 3D tour
 *
 * The main "Explore Menu" call-to-action on the landing shatters the current
 * view the same way (clone of the page in CSS clip-path shards) while the Menu
 * slide swaps in behind — the back button and further clicks keep working.
 * That CTA shatter is the effect from the brief: click/tap → cracks spread from
 * the click point (~0.3 s) → 30–45 irregular shards fall, spin in 3D, catch a
 * white edge highlight and fade (~1.2 s) → the next section is revealed behind.
 *
 * ── Turn it off ─────────────────────────────────────────────────────────────
 *   INTRO_ENABLED  = false   → no opening sequence (site loads normally)
 *   SHATTER_ON_CTA = false   → no shatter on the CTA button (plain slide switch)
 *   add ?nointro=1 to the URL, or turn on "Reduce motion" in the OS, to get the
 *   calm, still version (no cracks, no falling shards, no entrance animation).
 */

export const INTRO_ENABLED = true;   // the glass + logo opening on first load
export const SHATTER_ON_CTA = true;  // the shatter transition on the main CTA

const BREAK_MS = 300;   // cracks spread for ~0.3 s before the glass lets go
const FALL_MS = 1250;   // shards fall + fade for ~1.2 s

const REDUCED = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const rnd = (a, b) => a + Math.random() * (b - a);
const NS = 'http://www.w3.org/2000/svg';

/* ═══════════════════════ geometry: Voronoi glass shards ═══════════════════════ */

/** Clip a convex polygon to the half-plane of points closer to (ax,ay) than (bx,by). */
function clipHalfPlane(poly, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, mx = (ax + bx) / 2, my = (ay + by) / 2;
  const f = (p) => (p[0] - mx) * dx + (p[1] - my) * dy; // ≤ 0 → keep
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length];
    const fp = f(p), fq = f(q);
    if (fp <= 0) out.push(p);
    if ((fp < 0 && fq > 0) || (fp > 0 && fq < 0)) {
      const t = fp / (fp - fq);
      out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
    }
  }
  return out;
}

/** Seeds: denser rings around the impact point (small slivers near the tap,
 *  bigger pieces further away) + a light uniform fill. */
function makeSeeds(cx, cy, W, H, n) {
  const min = Math.min(W, H);
  const seeds = [];
  const push = (x, y) => seeds.push([
    Math.max(-min * 0.18, Math.min(W + min * 0.18, x)),
    Math.max(-min * 0.18, Math.min(H + min * 0.18, y))
  ]);
  const rings = [
    [min * 0.075, Math.max(3, Math.round(n * 0.13))],
    [min * 0.20, Math.max(5, Math.round(n * 0.28))],
    [min * 0.44, Math.max(6, Math.round(n * 0.34))]
  ];
  for (const [radius, count] of rings) {
    const off = Math.random() * Math.PI * 2;
    for (let k = 0; k < count; k++) {
      const a = off + (k / count) * Math.PI * 2 + rnd(-0.42, 0.42);
      const r = radius * rnd(0.72, 1.32);
      push(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    }
  }
  let guard = 0;
  while (seeds.length < n && guard++ < n * 40) {
    const x = rnd(0, W), y = rnd(0, H);
    if (seeds.some((p) => (p[0] - x) ** 2 + (p[1] - y) ** 2 < (min * 0.08) ** 2)) continue;
    push(x, y);
  }
  return seeds;
}

const RECT = (W, H) => [[0, 0], [W, 0], [W, H], [0, H]];

/** Voronoi cells (convex polygons) clipped to the viewport. */
function voronoiCells(seeds, W, H) {
  const cells = [];
  for (let i = 0; i < seeds.length; i++) {
    let poly = RECT(W, H);
    const [ax, ay] = seeds[i];
    for (let j = 0; j < seeds.length && poly.length > 2; j++) {
      if (j === i) continue;
      poly = clipHalfPlane(poly, ax, ay, seeds[j][0], seeds[j][1]);
    }
    if (poly.length < 3) continue;
    let area = 0, bx = Infinity, by = Infinity, mx = -Infinity, my = -Infinity;
    for (let k = 0; k < poly.length; k++) {
      const [x1, y1] = poly[k], [x2, y2] = poly[(k + 1) % poly.length];
      area += x1 * y2 - x2 * y1;
      if (x1 < bx) bx = x1; if (x1 > mx) mx = x1;
      if (y1 < by) by = y1; if (y1 > my) my = y1;
    }
    area = Math.abs(area) / 2;
    if (area < 24) continue; // pulverised dust at the impact point
    cells.push({ poly, area, bx, by, bw: Math.max(1, mx - bx), bh: Math.max(1, my - by) });
  }
  return cells;
}

/** Interior edges shared by two cells → these become the crack lines, so the
 *  cracks that spread over 0.3 s are exactly where the glass then splits. */
function crackEdges(cells) {
  const map = new Map();
  const r1 = (v) => Math.round(v * 10) / 10;
  for (const c of cells) {
    const p = c.poly;
    for (let i = 0; i < p.length; i++) {
      const a = p[i], b = p[(i + 1) % p.length];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len < 2) continue;
      const ka = r1(a[0]) + ',' + r1(a[1]), kb = r1(b[0]) + ',' + r1(b[1]);
      const key = ka < kb ? ka + '|' + kb : kb + '|' + ka;
      const e = map.get(key);
      if (e) e.n++; else map.set(key, { a, b, n: 1, len });
    }
  }
  return [...map.values()].filter((e) => e.n >= 2);
}

/* ═══════════════════════ visual layers ═══════════════════════ */

function buildCracks(edges, x, y, W, H) {
  const wrap = document.createElement('div');
  wrap.className = 'shatter-fx';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('class', 'shatter-cracks');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.setAttribute('aria-hidden', 'true');
  const maxD = Math.hypot(Math.max(x, W - x), Math.max(y, H - y)) || 1;
  for (const e of edges) {
    const d = Math.min(Math.hypot(e.a[0] - x, e.a[1] - y), Math.hypot(e.b[0] - x, e.b[1] - y));
    const delay = Math.min(0.09, (d / maxD) * 0.09) + rnd(0, 0.025);
    const len = Math.max(4, Math.round(e.len));
    const w = (1.05 + 1.15 * (1 - Math.min(1, d / 520))).toFixed(2);
    for (const cls of ['c-glow', 'c-ln']) {
      const ln = document.createElementNS(NS, 'line');
      ln.setAttribute('x1', e.a[0].toFixed(1)); ln.setAttribute('y1', e.a[1].toFixed(1));
      ln.setAttribute('x2', e.b[0].toFixed(1)); ln.setAttribute('y2', e.b[1].toFixed(1));
      ln.setAttribute('class', cls);
      ln.style.setProperty('--len', len);
      ln.style.setProperty('--d', delay.toFixed(3) + 's');
      if (cls === 'c-ln') ln.style.setProperty('--w', w);
      svg.appendChild(ln);
    }
  }
  wrap.appendChild(svg);
  const fl = document.createElement('div');
  fl.className = 'shatter-flash';
  fl.style.left = x + 'px'; fl.style.top = y + 'px';
  wrap.appendChild(fl);
  return wrap;
}

/** Shard layer: one clipped div per cell, carrying a full-view "shot" plus an
 *  SVG outline for the white glass edge highlight. */
function buildShardLayer(cells, shotFactory, x, y) {
  const layer = document.createElement('div');
  layer.className = 'shatter-layer';
  layer.innerHTML = `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
    <linearGradient id="kdlGlassFill" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#ffffff" stop-opacity=".34"/>
      <stop offset=".45" stop-color="#ffffff" stop-opacity=".04"/>
      <stop offset="1" stop-color="#ffe2b8" stop-opacity=".22"/>
    </linearGradient></defs></svg>`;

  const items = [];
  for (const c of cells) {
    const el = document.createElement('div');
    el.className = 'shard';
    el.style.left = c.bx + 'px'; el.style.top = c.by + 'px';
    el.style.width = c.bw + 'px'; el.style.height = c.bh + 'px';
    const localPx = c.poly.map(([px, py]) => `${(px - c.bx).toFixed(1)}px ${(py - c.by).toFixed(1)}px`).join(',');
    el.style.clipPath = `polygon(${localPx})`;
    el.style.webkitClipPath = `polygon(${localPx})`;

    const shot = shotFactory();
    shot.style.left = -c.bx + 'px'; shot.style.top = -c.by + 'px';
    el.appendChild(shot);

    const edge = document.createElementNS(NS, 'svg');
    edge.setAttribute('class', 'shard-edge');
    edge.setAttribute('viewBox', `0 0 ${c.bw.toFixed(1)} ${c.bh.toFixed(1)}`);
    edge.setAttribute('preserveAspectRatio', 'none');
    const poly = document.createElementNS(NS, 'polygon');
    poly.setAttribute('points', c.poly.map(([px, py]) => `${(px - c.bx).toFixed(1)},${(py - c.by).toFixed(1)}`).join(' '));
    poly.setAttribute('fill', 'url(#kdlGlassFill)');
    poly.setAttribute('stroke', 'rgba(255,255,255,.85)');
    poly.setAttribute('stroke-width', '1.3');
    poly.setAttribute('stroke-linejoin', 'round');
    edge.appendChild(poly);
    el.appendChild(edge);
    layer.appendChild(el);

    // physics: small shards near the tap fly fastest, everything falls & spins
    let sx = 0, sy = 0;
    for (const [px, py] of c.poly) { sx += px; sy += py; }
    const cx = sx / c.poly.length, cy = sy / c.poly.length;
    const dx = cx - x, dy = cy - y, dist = Math.hypot(dx, dy) || 1;
    const near = 1 / (1 + dist / 300);
    const speed = rnd(140, 320) + 520 * near * rnd(0.5, 1);
    items.push({
      el, cx, cy,
      vx: (dx / dist) * speed + rnd(-60, 60),
      vy: (dy / dist) * speed - rnd(30, 140),
      g: rnd(1500, 2100),
      ax: rnd(-160, 160), ay: rnd(-160, 160), az: rnd(-150, 150),
      delay: rnd(0, 0.05),
      dur: rnd(1.02, 1.28),
      fade: rnd(0.46, 0.62)
    });
  }
  return { layer, items };
}

/* shot factories */
function glassShot(W, H) {
  const shot = document.createElement('div');
  shot.className = 'shard-shot';
  shot.style.width = W + 'px'; shot.style.height = H + 'px';
  const fill = document.createElement('div');
  fill.className = 'glass-fill';
  shot.appendChild(fill);
  return shot;
}

/** Snapshot of the visible app (clones of body children; inactive slides and
 *  ids stripped; fixed chrome pinned to the viewport; 3D canvas → still frame). */
function snapshotView(captureCanvas) {
  const src = document.createElement('div');
  src.className = 'shatter-src';
  let bg = '';
  try { bg = getComputedStyle(document.body).backgroundColor; } catch (_) { /* */ }
  if (!bg || bg === 'rgba(0, 0, 0, 0)' || bg === 'transparent') bg = 'var(--c-bg, #fbf5ea)';
  src.style.cssText = `position:fixed;inset:0;overflow:hidden;pointer-events:none;z-index:960;background:${bg}`;
  for (const child of [...document.body.children]) {
    if (child.matches('script, noscript, template, style, link')) continue;
    if (child.classList.contains('shatter-src') || child.classList.contains('shatter-layer') || child.classList.contains('shatter-fx') || child.classList.contains('intro')) continue;
    const cs = getComputedStyle(child);
    if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) continue;
    const clone = child.cloneNode(true);
    clone.querySelectorAll('.slide:not(.active)').forEach((el) => el.remove());
    // the live app toggles .active on every .slide it finds — detach clones from that
    clone.querySelectorAll('.slide').forEach((el) => { el.classList.remove('slide', 'active'); el.classList.add('shard-slide'); });
    const oCvs = child.querySelector('#tour-stage canvas');
    const cCvs = clone.querySelector('#tour-stage canvas');
    if (cCvs) {
      let url = null;
      try { url = captureCanvas ? captureCanvas() : null; } catch (_) { url = null; }
      const rep = document.createElement(url ? 'img' : 'div');
      if (url) { rep.src = url; rep.alt = ''; } else { rep.style.background = '#1c120a'; }
      rep.className = cCvs.className;
      rep.style.cssText = cCvs.style.cssText;
      cCvs.replaceWith(rep);
    }
    clone.querySelectorAll('[id]').forEach((el) => el.removeAttribute('id'));
    src.appendChild(clone);
  }
  return src;
}

/** Inside an attached, viewport-sized snapshot root: re-anchor position:fixed
 *  elements as absolute at their measured screen rect (transforms neutralised),
 *  so each shard — which becomes a containing block once it animates — shows
 *  overlays (cookie banner, toasts, progress bar…) exactly where they were. */
function pinFixed(root) {
  root.querySelectorAll('*').forEach((el) => {
    let cs;
    try { cs = getComputedStyle(el); } catch (_) { return; }
    if (cs.position !== 'fixed') return;
    if (cs.display === 'none' || cs.visibility === 'hidden') return;
    const r = el.getBoundingClientRect();
    el.style.position = 'absolute';
    el.style.left = r.left + 'px';
    el.style.top = r.top + 'px';
    el.style.right = 'auto';
    el.style.bottom = 'auto';
    el.style.transform = 'none';
  });
}

/* ═══════════════════════ the shatter engine ═══════════════════════ */

let BUSY = false;

/**
 * Break the current view into shards from (x, y) and reveal what sits behind.
 *   mode 'glass' → shards are stylised frosted-glass pieces (no snapshot)
 *   mode 'view'  → snapshot of the whole visible app
 * swap() runs at the moment the glass lets go (switch slide / remove overlay).
 */
function runShatter({ x, y, mode = 'glass', captureCanvas = null, swap = null }) {
  const W = window.innerWidth, H = window.innerHeight;
  if (BUSY || REDUCED()) {
    if (swap) swap();
    return Promise.resolve();
  }
  BUSY = true;
  x = Math.max(0, Math.min(W, x)); y = Math.max(0, Math.min(H, y));

  return new Promise((resolve) => {
    const done = () => { BUSY = false; resolve(); };
    try {
      // 30–44 shards; phones get the lower end so the fall stays at 60 fps
      const area = W * H;
      const n = Math.max(30, Math.min(44, Math.round(29 + Math.sqrt(area) / 58)));
      const cells = voronoiCells(makeSeeds(x, y, W, H, n), W, H);
      const edges = crackEdges(cells);

      // 1) snapshot of what is on screen right now (cracks spread over it)
      let src = null, origScroll = 0;
      if (mode === 'view') {
        const oActive = document.querySelector('.slide.active');
        origScroll = oActive ? oActive.scrollTop : 0;
        src = snapshotView(captureCanvas);
        document.body.appendChild(src);
        pinFixed(src);
        const cActive = src.querySelector('.shard-slide') || src.querySelector('.slide.active');
        if (cActive) cActive.scrollTop = origScroll;
      }

      // template that every shard's "shot" is cloned from
      let template = null;
      if (src) {
        template = src.cloneNode(true);
        template.removeAttribute('id');
        template.className = 'shard-shot';
        template.style.cssText = `position:absolute;left:0;top:0;width:${W}px;height:${H}px;overflow:hidden;z-index:auto;pointer-events:none;background:${src.style.background};`;
      }
      const shotFactory = () => {
        if (template) return template.cloneNode(true);
        return glassShot(W, H);
      };

      // 2) cracks spread out from the exact tap point over ~0.3 s
      const fx = buildCracks(edges, x, y, W, H);
      document.body.appendChild(fx);

      // 3) while the cracks draw, pre-build the shards (they tile the screen
      //    exactly, so they can sit there invisibly until the glass lets go —
      //    this keeps the heavy DOM work out of the release frame)
      let built = null;
      setTimeout(() => {
        try {
          built = buildShardLayer(cells, shotFactory, x, y);
          document.body.appendChild(built.layer);
          if (origScroll) built.layer.querySelectorAll('.shard-slide').forEach((s) => { s.scrollTop = origScroll; });
        } catch (e) { console.warn('shatter build failed:', e); built = null; }
      }, 130);

      // 4) the glass lets go
      setTimeout(() => {
        try {
          if (!built) built = buildShardLayer(cells, shotFactory, x, y); // fallback: build now
          const { layer, items } = built;
          if (!layer.isConnected) document.body.appendChild(layer);
          if (origScroll) layer.querySelectorAll('.shard-slide').forEach((s) => { s.scrollTop = origScroll; });
          // the next view is already sitting right behind
          try { if (swap) swap(); } catch (e) { console.warn(e); }
          if (src) src.remove();
          fx.classList.add('fade');

          // 5) gravity, 3D spin, fade — plain rAF
          const t0 = performance.now();
          const tick = (now) => {
            const t = (now - t0) / 1000;
            let alive = false;
            for (const it of items) {
              if (it.done) continue;
              const tau = t - it.delay;
              if (tau < 0) { alive = true; continue; }
              const k = tau / it.dur;
              if (k >= 1) { it.done = true; it.el.style.display = 'none'; continue; }
              alive = true;
              const px = it.vx * tau;
              const py = it.vy * tau + 0.5 * it.g * tau * tau;
              const op = k < it.fade ? 1 : 1 - (k - it.fade) / (1 - it.fade);
              it.el.style.transform = `perspective(900px) translate3d(${px.toFixed(1)}px, ${py.toFixed(1)}px, 0) rotateX(${(it.ax * tau).toFixed(1)}deg) rotateY(${(it.ay * tau).toFixed(1)}deg) rotateZ(${(it.az * tau).toFixed(1)}deg)`;
              it.el.style.opacity = op < 0.02 ? '0' : op.toFixed(3);
            }
            if (alive) requestAnimationFrame(tick);
            else { layer.remove(); fx.remove(); done(); }
          };
          requestAnimationFrame(tick);
          // safety net in case rAF is throttled (background tab etc.)
          setTimeout(() => { if (layer.isConnected) { layer.remove(); fx.remove(); } }, BREAK_MS + FALL_MS + 2200);
        } catch (e) {
          console.warn('shatter failed:', e);
          if (src) src.remove();
          fx.remove();
          done();
        }
      }, BREAK_MS);
    } catch (e) {
      console.warn('shatter failed:', e);
      if (src) src.remove();
      if (swap) swap();
      done();
    }
  });
}

/** Shatter transition for the main CTA inside the app (home → menu). */
export function shatterTo({ x, y, captureCanvas, swap }) {
  if (!SHATTER_ON_CTA || REDUCED()) { if (swap) swap(); return Promise.resolve(); }
  return runShatter({ x, y, mode: 'view', captureCanvas, swap });
}

/* ═══════════════════════ opening sequence ═══════════════════════ */

/**
 * Glass → shatter → Kaadhale logo animation → dissolve into the landing
 * (home slide: one Explore Menu button + the 3D walkthrough).
 */
export function playIntro(site, { initial = 'home' } = {}) {
  let skipByQuery = false;
  try { skipByQuery = new URLSearchParams(location.search).has('nointro'); } catch (_) { /* */ }
  if (!INTRO_ENABLED || skipByQuery) return Promise.resolve();
  const brand = site?.brand || {};
  const reduced = REDUCED();

  return new Promise((resolve) => {
    const root = document.createElement('div');
    root.className = 'intro';
    root.id = 'intro-root';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-label', 'Welcome to Kaadhale');
    root.innerHTML = `
      <div class="intro-stage" id="intro-stage">
        <div class="st-glow" aria-hidden="true"></div>
        <div class="st-inner">
          <div class="st-logo"><img src="img/logo.png" alt="KAADHALE — Pure Vegetarian · Secunderabad" width="360" height="151"></div>
          <div class="st-telugu" lang="te">${esc(brand.telugu || 'కాధాలే')}</div>
          <div class="st-tag">${esc(brand.tagline || 'Pure Vegetarian · Secunderabad')}</div>
          <div class="st-rule" aria-hidden="true"></div>
          <div class="st-veg">100% Pure Veg</div>
        </div>
      </div>
      <button class="glass-pane" id="glass-pane" type="button" aria-label="Break the glass and enter Kaadhale"></button>`;
    document.body.appendChild(root);
    const appEl = document.querySelector('#app');
    if (appEl) appEl.inert = true;

    const pane = root.querySelector('#glass-pane');
    const stage = root.querySelector('#intro-stage');

    let resolved = false;
    let broke = false;
    let autoTimer = 0, revealTimer = 0;
    const startSlide = ['home', 'menu', 'best', 'reserve', 'cart', 'account', 'reviews', 'about', 'contact', 'legal'].includes(initial) ? initial : 'home';

    const finish = () => {
      if (resolved) return;
      resolved = true;
      clearTimeout(autoTimer); clearTimeout(revealTimer);
      window.removeEventListener('keydown', onKey);
      if (appEl) appEl.inert = false;
      root.classList.add('leaving');
      const done = () => { root.remove(); resolve(); };
      if (reduced) done(); else setTimeout(done, 560);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') finish();
      else if ((e.key === 'Enter' || e.key === ' ') && broke) { e.preventDefault(); finish(); }
    };
    window.addEventListener('keydown', onKey);

    /* calm, still version for "reduce motion": logo stage only, no glass */
    if (reduced) {
      pane.remove();
      stage.classList.add('still');
      revealTimer = setTimeout(finish, 2400);
      root.addEventListener('click', finish);
      return;
    }

    stage.style.visibility = 'hidden';

    /* phase 1 — break the glass, reveal the logo stage behind the shards */
    const breakGlass = (x, y) => {
      if (broke) return; broke = true;
      clearTimeout(autoTimer);
      stage.style.visibility = 'visible';
      stage.classList.add('anim');
      runShatter({ x, y, mode: 'glass', swap: () => pane.remove() });
      // phase 2 — after the logo entrance, dissolve into the landing slide
      revealTimer = setTimeout(finish, 3450);
    };
    pane.addEventListener('click', (e) => {
      const r = root.getBoundingClientRect();
      const viaKey = e.detail === 0 || (e.clientX === 0 && e.clientY === 0);
      breakGlass(viaKey ? r.width / 2 : e.clientX, viaKey ? r.height * 0.46 : e.clientY);
    });
    autoTimer = setTimeout(() => breakGlass(window.innerWidth / 2, window.innerHeight * 0.46), 1150);
  });
}
