# KAADHALE — Pure Vegetarian Restaurant · Website

A complete, production-ready website for **Kaadhale – Pure Vegetarian Restaurant**
(1-1-8 Sarojini Devi Road, opp. Clock Tower, Secunderabad 500003 · +91 88857 01851).

One Node.js process serves everything: the public site (a slide-based single-page app with a
WebGL 3D walkthrough), a JSON API, and a password-protected admin panel. Data lives in a local
SQLite file — no external services required.

---

## Quick start

```bash
npm install          # installs dependencies (Node ≥ 18.18)
cp .env.example .env # then edit .env (see below)
npm run seed         # creates data/kaadhale.db with menu, tables, content, admin login
npm start            # → http://localhost:3000   (admin: /admin)
```

On first deploy, set a strong `ADMIN_PASSWORD` and your real `ADMIN_EMAIL` in `.env` **before** running
`npm run seed`. To change the admin email later: edit `.env`, delete the admin row
(`sqlite3 data/kaadhale.db "DELETE FROM users WHERE role='admin'"`) and re-run `npm run seed`
(or simply update the email in the database — the panel is e-mailed-login only).

Useful scripts:

| Command | What it does |
|---|---|
| `npm start` | runs the site on `PORT` (default 3000), bound to `0.0.0.0` |
| `npm run dev` | same, with `node --watch` auto-restart |
| `npm run seed` | idempotent: imports menu (150 items), 40 tables (26 reservable = 65 %), default text, admin account, demo data if `DEMO_DATA=1` |
| `npm run test:smoke` | end-to-end API smoke test (24 checks) against `BASE_URL` (default `http://localhost:3000`) |

---

## Environment variables (`.env`)

| Key | Purpose |
|---|---|
| `PORT` | HTTP port (default `3000`) |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | credentials created for the admin panel by `npm run seed` |
| `EMAIL_MODE` | `console` = verification / order / booking e-mails are written to `data/outbox.log` and signup returns a `devVerifyUrl`; `smtp` = real e-mail |
| `SMTP_URL` | e.g. `smtps://user:pass@smtp.example.com:465` (when `EMAIL_MODE=smtp`) |
| `MAIL_FROM` | From address for outgoing mail |
| `PUBLIC_ORIGIN` | public URL of the site (https://…) — used in e-mails and CSRF origin check |
| `ALLOWED_ORIGINS` | comma-separated extra origins allowed to call the API (CORS) |
| `TRUST_PROXY` | set to `1` when running behind a reverse proxy / load balancer |
| `COOKIE_SECURE` | `1` to force Secure cookies (auto when behind HTTPS proxy) |
| `DATA_DIR` | where `kaadhale.db` and `outbox.log` live (default `./data`) |
| `DEMO_DATA` | `1` seeds a demo customer, 4 sample orders and 14 days of analytics |

**Never commit `.env`** — it is git-ignored. `.env.example` documents every key.

---

## What's in the site

**Public pages (single-page app, each a full side-by-side "slide"):**

1. **Home** — glass-breaking load intro → Kaadhale logo animation → landing with the **Kaadhale
   intro lockup** (logo → Telugu → tagline → *100% Pure Veg*) in the hero panel beside the
   headline, a **3D walkable restaurant tour** (WASD / on-screen pad, 5 jump-to viewpoints,
   generated from the two supplied interior photos) and ONE *Explore Menu* CTA. The hero lockup
   replays its entrance animation every time the landing slide appears. Tapping *Explore Menu*
   shatters the page from the tap point and reveals the Menu slide behind the falling shards.
2. **Menu** — all 150 dishes in 16 categories, search, category chips, dish photos where supplied
   (designed category tiles otherwise), detail sheet, qty stepper + add-to-cart.
3. **Best sellers** — the top 10 with prices and quick add.
4. **Reserve a table** — pick a date + party size; live availability of the 26 reservable tables
   (65 % of 40) in 2-hour slots 7 AM–11 PM; ₹100 fee fully adjusted on the bill; returns a
   **reservation number + table number** instantly; free cancellation up to 2 h before.
5. **Your cart** — home delivery (₹40 fee) / takeaway / dine-in; card or UPI (simulated gateway
   with Luhn + UPI-handle validation) or pay at the restaurant; GST 5 %.
6. **Your account** — signup, e-mail verification (mandatory before cart/reserve), sign-in,
   orders tab, reservations tab (cancel), profile & password change, DPDP data export/erase.
7. **Reviews** — real Google rating summary (4.6 ★ · 6,895 reviews) + moderated customer reviews
   (nothing shown until approved; never edited, only hidden/replied).
8. **About us** — story, interior photos, animated location map, hours.
9. **Contact us** — form (stored + e-mailed), phone, address, plus code, map link.
10. **Terms & policies** — Terms & Conditions, Privacy Policy, Refund Policy, Cookie Policy,
    expandable FAQ, "last updated" dates, print + copy buttons.

**Extras:** cookie consent banner (essential/all, gates analytics), site search, back-to-top,
mobile nav, loading + reveal animations, hover states, scroll progress bar, sticky headers,
skip-to-content link, password visibility toggles, UTM capture, success/error states,
confirmation modals, floating contact button (call/WhatsApp), dark-mode toggle.

**Admin panel (`/admin`)** — login by e-mail:
overview KPIs · orders (accept → preparing → out for delivery/ready → delivered, or decline with
refund) · reservations (seat/complete/cancel/no-show) · menu & prices (edit/add, best-seller,
availability) · website text (hero, announcement, about, contact, Google block, policies, FAQ,
hours) · design (4 colour themes site-wide) · reviews (approve/hide/reply) · messages ·
customers · analytics (7/14/30/90 days, views→cart→orders funnel, top sections, sources) ·
audit log · security notes. The admin panel can edit content and prices only — it never exposes
code, environment variables or internal files.

---

## Security & privacy

- Bcrypt-hashed passwords, server-side sessions in httpOnly `SameSite=Lax` cookies, CSRF tokens on
  every state-changing request, revocation on logout/password change.
- Strict Content-Security-Policy (no inline scripts), `X-Frame-Options`, HSTS, nosniff,
  Referrer-Policy, Permissions-Policy; CORS allow-list.
- Rate limiting on all APIs + stricter buckets on auth, posts and orders; `sanitize-html` on
  every free-text field; all prices, fees and totals computed server-side.
- Email verification required before reserving/ordering; admin routes behind role check.
- Privacy (India **DPDP Act**): first-party, consent-gated analytics with no IP storage, no
  third-party trackers or ad IDs; essential cookies only by default; data export/erasure from
  *Your account*; business contact for data requests shown on every policy page.
- No fake reviews: the DB starts with zero reviews; the 4.6 ★ / 6,895 figure is the Google
  summary from the brief, labelled "as of".

---

## Project layout

```
server/
  index.js        express app: static, CSP/security headers, CORS, aliases (/admin, /terms…), 404
  defaults.js     default website text (hero, about, contact, policies, FAQ, hours…)
  db.js           better-sqlite3 schema (WAL) — users, sessions, menu, tables, orders…
  seed.js         idempotent seed (npm run seed)
  security.js     bcrypt, sanitisation, sessions, CSRF, email tokens, audit log
  mailer.js       console (data/outbox.log) or SMTP
  payments.js     simulated card/UPI gateway (Luhn, UPI regex, PAY-/RSV- refs)
  menu.json       150 dishes × 16 categories (imported by seed)
  routes/         auth.js · public.js · orders.js · admin.js
public/
  index.html      the SPA shell        admin.html / admin.js / admin.css   admin panel
  verify-email.html + js/verify.js     e-mail verification landing page    404.html
  js/             app.js (slides) · tour.js (3D walkthrough) · intro.js · api.js · ui.js · icons.js
  css/            styles.css · fonts.css (self-hosted fonts) · admin.css
  img/            logo, interiors, 9 dish photos, 16 SVG category tiles
  vendor/         three.module.min.js (r160, self-hosted)
  fonts/          self-hosted woff2 files (Cormorant, Jost, Telugu) — no external font CDNs
data/             kaadhale.db (+WAL) and outbox.log — created by seed, git-ignored
scripts/          smoke-test.js (npm run test:smoke)
```

---

## The glass-shatter intro & CTA transition

On every fresh page load the site opens with a frosted glass pane — no text on it — that cracks
and shatters on its own a moment after load (tap sooner to break it from that exact point
instead). The impact point
cracks outward for ~0.3 s, the pane breaks into 30–44 irregular shards (Voronoi cells — not a
grid) that fall with gravity, spin in 3D, catch a white edge highlight and fade over ~1.2 s,
revealing the Kaadhale logo animation (logo → Telugu → tagline → *100% Pure Veg* text — no
veg-square logo). The logo stage then dissolves into the landing slide, which holds the
single **Explore Menu** button, the 3D walkthrough, and the same Kaadhale intro lockup
(logo → Telugu → tagline → *100% Pure Veg*) in the hero panel where two dish photos used to
sit — its entrance replays each time the landing appears. Tapping **Explore Menu** runs the same
shatter on the live page (the view is cloned into CSS `clip-path` shards) with the Menu already
rendered behind; the back button and further clicks work normally.

The landing's 3D walkthrough sits beside a *Jump to a spot* panel (five viewpoints); there is no
"Reference photos" strip anymore.

Plain JavaScript + `requestAnimationFrame`, no libraries. With **Reduce motion** on, the site shows
a calm, still version (logo stage only, plain slide switch — no cracks, no falling shards).
`Escape` skips the opening at any time (there is no on-screen Skip button and no hint text).

| To turn it off | Do this |
|---|---|
| Opening glass + logo sequence only | set `INTRO_ENABLED = false` at the top of `public/js/intro.js` |
| Shatter on the Explore Menu button | set `SHATTER_ON_CTA = false` in `public/js/intro.js` |
| One-off, without editing code | open the site as `/?nointro=1` |

## Customising

- **Content, prices, theme:** everything is editable from the admin panel, no deploy needed.
- **Menu:** `server/menu.json` (or the admin *Menu & prices* tab). Item photos: drop
  `public/img/menu/<slug>.jpg` and set the item's image slug in `menu.json`.
- **Policies & FAQ:** admin → *Website text* (plain text; "Last updated" date included).
- **Colour palette:** admin → *Design* (4 themes: Copper, Sage, Ember, Monsoon). The palette
  lives in CSS variables in `public/css/styles.css`.
- **Tables:** `restaurant_tables` in SQLite (`reservable` = 0/1). 26 of 40 are bookable to hit
  the 65 % rule; change rows there and the availability API follows automatically.
- **3D tour:** `public/js/tour.js` — room 15 × 20 m, tables, viewpoints and colliders are all
  data arrays at the top of `RestaurantTour`.

## Deploying

See **`DEPLOY.md`** for the full step-by-step guide (VPS + nginx + HTTPS, Render.com, Railway/Fly.io),
the production `.env`, a post-deploy checklist and troubleshooting. The short version:

```bash
npm ci && cp .env.example .env   # edit .env (ADMIN_EMAIL, ADMIN_PASSWORD, PUBLIC_ORIGIN …)
npm start                        # seeds on first run, then serves on :3000
```

`npm start` now runs the (idempotent) seed before the server, so one-command hosts work out
of the box. Put a TLS-terminating reverse proxy in front and set `TRUST_PROXY=1`,
`COOKIE_SECURE=1`, `PUBLIC_ORIGIN`; back up `data/kaadhale.db`.
