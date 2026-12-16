# Deploying KAADHALE

This folder is a complete, self-contained Node.js app: an Express server that serves the
static site from `public/` and the JSON API from `/api`, with a SQLite database in `data/`
(created and seeded automatically on first start).

## What you need

- **Node.js 18.18 or newer** (20 LTS recommended) — https://nodejs.org
- ~300 MB disk (dependencies are ~50 MB; the site is ~4 MB)
- Nothing else — no external database, no third-party services

## Run it anywhere in 3 commands

```bash
npm ci            # install dependencies (use `npm install` if you have no package-lock)
cp .env.example .env    # then edit .env (see below)
npm start         # seeds the database on first run, then serves on port 3000
```

Open http://localhost:3000 · Admin panel: http://localhost:3000/admin

`npm start` runs `node server/seed.js && node server/index.js`. Seeding is **idempotent** —
it creates menu (150 items), tables (40, 26 reservable), default content, and the admin
account only if missing, so it is safe on every boot.

## .env for a real (public) deployment

```ini
PORT=3000
NODE_ENV=production
PUBLIC_ORIGIN=https://your-domain.com     # used in verification e-mails + CSRF origin check
TRUST_PROXY=1                             # when behind nginx / Render / Railway / any proxy
COOKIE_SECURE=1                           # set after HTTPS is live (secure cookies)
ADMIN_EMAIL=you@your-domain.com           # admin login (created by the seed on first run)
ADMIN_PASSWORD=choose-a-long-password     # used only at seed time; change it later in the site
EMAIL_MODE=console                        # or: EMAIL_MODE=smtp + SMTP_URL (see below)
DEMO_DATA=0                               # 1 = add a demo customer/orders for testing only
```

Notes

- **Admin account** is created from `ADMIN_EMAIL` / `ADMIN_PASSWORD` the first time the
  seed runs. If you leave `ADMIN_PASSWORD` empty, a random password is printed in the
  log once. After logging in you can change it in *Your account → Change password*.
- **E-mail verification** defaults to `console` mode: mails are written to
  `data/outbox.log` and the signup screen shows the verification link. For real e-mail set
  `EMAIL_MODE=smtp`, `SMTP_URL=smtp://user:pass@smtp.yourprovider.com:587`, `MAIL_FROM=...`
  and run `npm i nodemailer` (it is the only optional dependency).
- **Database**: `data/kaadhale.db`. Back it up by copying the file (plus `-wal`/`-shm`
  while running, or just stop the server first). Set `DATA_DIR=/some/persistent/path`
  to move it (needed on hosts with ephemeral disks — see Render/Railway below).
- `.env`, `data/` and `node_modules/` are git-ignored. Never commit `.env`.

## Option A — VPS with a domain (recommended for a real restaurant)

On Ubuntu 22.04+ with a domain pointing at the server:

```bash
# 1) Node 20 + build tools (better-sqlite3 uses a prebuilt binary, but keep build-essential)
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash - && sudo apt-get install -y nodejs nginx

# 2) Unzip the app
sudo mkdir -p /var/www/kaadhale && cd /var/www/kaadhale
sudo unzip /path/to/kaadhale-deploy.zip
sudo npm ci --omit=dev
sudo cp .env.example .env && sudo nano .env      # set the values from the section above

# 3) Run it as a service that restarts on boot
sudo tee /etc/systemd/system/kaadhale.service > /dev/null <<'EOF'
[Unit]
Description=KAADHALE website
After=network.target

[Service]
WorkingDirectory=/var/www/kaadhale
ExecStart=/usr/bin/npm start
Restart=always
Environment=NODE_ENV=production

[Install]
WantedBy=multi-user.target
EOF
sudo systemctl enable --now kaadhale

# 4) nginx reverse proxy + free HTTPS
sudo tee /etc/nginx/sites-available/kaadhale > /dev/null <<'EOF'
server {
  listen 80;
  server_name your-domain.com www.your-domain.com;
  client_max_body_size 2m;
  location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
  }
}
EOF
sudo ln -s /etc/nginx/sites-available/kaadhale /etc/nginx/sites-enabled/ && sudo nginx -t && sudo systemctl reload nginx
sudo apt-get install -y certbot python3-certbot-nginx && sudo certbot --nginx -d your-domain.com -d www.your-domain.com
```

Then set `PUBLIC_ORIGIN=https://your-domain.com` and `COOKIE_SECURE=1` in `.env` and
`sudo systemctl restart kaadhale`.

## Option B — Render.com (no server admin)

1. Push this folder to a Git repo (without `node_modules`, `.env`, `data/`), or use Render's
   "Deploy from a Git URL".
2. **New → Web Service** → connect the repo.
   - Build command: `npm ci`
   - Start command: `npm start`
   - Environment: add `NODE_ENV=production`, `PUBLIC_ORIGIN=https://<your-app>.onrender.com`,
     `TRUST_PROXY=1`, `COOKIE_SECURE=1`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `EMAIL_MODE`.
3. **Add a Disk** (important — Render's default filesystem is wiped on deploy):
   mount it at `/var/data`, size 1 GB, and add env `DATA_DIR=/var/data`.
4. Deploy. First boot seeds the database; open `https://<your-app>.onrender.com`.

## Option C — Railway / Fly.io / any container host

The app needs no build step: `npm ci` then `npm start`, with a persistent volume for
`data/` (set `DATA_DIR` to the mount path). Environment variables are the same as above.
Set `TRUST_PROXY=1` and `COOKIE_SECURE=1` (both platforms terminate TLS in front of you).
For Fly.io, a volume mounted at `/data` + `DATA_DIR=/data` is enough; no Dockerfile needed
beyond a standard Node 20 image.

## After deploy — 3-minute checklist

1. Open `https://your-domain.com` — glass intro → landing → 3D tour → menu.
2. Sign in at `/admin` with your `ADMIN_EMAIL` / `ADMIN_PASSWORD`, then change the password.
3. Sign up as a customer (check `data/outbox.log` or your inbox for the verification link).
4. Reserve a table and place a small test order; accept it in the admin panel.
5. Confirm `https://your-domain.com/api/health` returns `{"ok":true}`.
6. Optional: `BASE_URL=https://your-domain.com npm run test:smoke` — 24 API checks.

## Everyday operations

| Task | How |
|---|---|
| Change text / prices / theme | Admin panel → Website text · Menu & prices · Design (no deploy needed) |
| Backup | copy `data/kaadhale.db` (stop the server, or copy `.db` + `.db-wal` + `.db-shm` together) |
| Restore | put the file back into `data/`, restart |
| Update the site | replace files, `npm ci`, restart (`npm start` re-seeds only what is missing) |
| Logs | `journalctl -u kaadhale -f` on a VPS; the host's log viewer elsewhere |

## Troubleshooting

- **`better-sqlite3` install error** → the host is missing build tools or uses an unsupported
  Node version. Use Node 20 LTS (`node -v`), then `rm -rf node_modules && npm ci`.
- **Cookies / sign-in fail behind a proxy** → set `TRUST_PROXY=1`; on HTTPS also `COOKIE_SECURE=1`.
- **"Cross-origin request blocked"** → set `PUBLIC_ORIGIN` to exactly the address in the browser.
- **Data resets on every deploy** → the disk is ephemeral; add a persistent disk and `DATA_DIR`.
- **Port already in use** → change `PORT` in `.env`.
- **No verification e-mails** → you are in console mode: see `data/outbox.log`, or configure SMTP.
