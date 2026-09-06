# Deployment Guide — Dr. Zone ERP (Single Hospital, Single Server)

Architecture: one Express/Mongoose API (modular monolith) + one Next.js
frontend + one MongoDB + Telegram bot process inside the API. No queues,
no Redis, no containers required.

---

## 1. Server requirements

| Resource | Minimum | Comfortable |
|---|---|---|
| vCPU | 2 | 4 |
| RAM | 2 GB | 4 GB |
| Disk | 20 GB SSD | 40 GB SSD |
| OS | Ubuntu 22.04 / Windows Server 2022 | — |

Measured baseline (local load test, 160k documents): peak RSS ≈ 100 MB,
all hot endpoints < 250 ms — sizing above is generous.

## 2. Software versions

- **Node.js 20 LTS** (tested with the repo's toolchain; avoid odd-numbered lines)
- **MongoDB 7.0+** (works on 6.0+; WiredTiger default)
- npm 10+
- Optional: `pm2` as process manager, `nginx` as reverse proxy

## 3. MongoDB setup

```js
// mongosh — create dedicated application user
use admin
db.createUser({ user: "drzone", pwd: "<STRONG-PASSWORD>", roles: [
  { role: "readWrite", db: "doctors-zone" }
]})
```

Enable auth in `mongod.conf`, bind to localhost unless a separate DB host is
used, and take backups per [BACKUP-RESTORE.md](./BACKUP-RESTORE.md).

## 4. Environment variables

`backend/.env` (never committed):

```env
NODE_ENV=production
PORT=5000
MONGODB_URI=mongodb://drzone:<PASSWORD>@127.0.0.1:27017/doctors-zone?authSource=admin
JWT_SECRET=<openssl rand -hex 32 — MUST be ≥32 chars; startup refuses to boot otherwise>
JWT_EXPIRE=30d
FRONTEND_URL=https://clinic.example.com

# Optional integrations (app boots fine without them)
TELEGRAM_BOT_TOKEN=<from @BotFather>       # absent → bot disabled, logged once
GEMINI_API_KEY=<optional AI triage>        # absent → local fallback used
CLOUD_NAME=/CLOUD_API_KEY/CLOUD_API_SECRET= # absent → uploads disabled
SMTP_HOST/SMTP_PORT/SMTP_USER/SMTP_PASS     # absent → email failures logged only
```

Startup is **fail-fast**: missing `MONGODB_URI` or weak/missing `JWT_SECRET`
aborts the boot with an explicit log line.

`frontend/.env.local`:

```env
NEXT_PUBLIC_API_URL=https://api.clinic.example.com/api
```

## 5. Build & migrate

```bash
# Backend
cd backend
npm ci                    # reproducible install from lockfile
npm run build             # tsc → dist/
npm run migrate:erp       # idempotent ERP migration; also repairs indexes
# npm run seed            # FIRST DEPLOYMENT ONLY — demo accounts

# Frontend
cd ../frontend
npm ci
npm run build
```

## 6. Process manager (pm2)

```bash
npm i -g pm2
cd backend
pm2 start dist/server.js --name doctors-zone-api --time \
  --max-memory-restart 600M
pm2 save && pm2 startup      # survive reboots
```

- Restart strategy: pm2 auto-restarts on crash; `--max-memory-restart` guards leaks.
- The app also handles `SIGTERM`/`SIGINT`: drains HTTP connections, closes the
  Mongo pool, then exits (clean with `pm2 reload doctors-zone-api`).

## 7. Reverse proxy & HTTPS (nginx)

```nginx
server {
  listen 443 ssl http2;
  server_name api.clinic.example.com;
  ssl_certificate     /etc/letsencrypt/live/api/fullchain.pem;
  ssl_certificate_key /etc/letsencrypt/live/api/privkey.pem;

  client_max_body_size 12m;           # lab-file uploads

  location / {
    proxy_pass http://127.0.0.1:5000;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;    # socket.io
    proxy_set_header Connection "upgrade";
  }
}
```

The API sets `trust proxy = 1`, so rate limiting sees real client IPs through
one proxy layer. Certificates: `certbot --nginx` renewals.

Serve the frontend on its own server block (`next start -p 3000` behind nginx)
or via any static host that supports Next.

## 8. Runtime configuration already built into the API

| Concern | Setting |
|---|---|
| Request body limit | JSON 1 MB (uploads via multipart to Cloudinary) |
| Security headers | helmet (+ CORP cross-origin for images) |
| NoSQL injection | express-mongo-sanitize on every request |
| Parameter pollution | hpp |
| CORS | pinned to `FRONTEND_URL`, credentials enabled; same origin for socket.io |
| Rate limits | global 600/15 min · login 20/15 min · register 10/h · booking 40/10 min (in-memory per instance) |
| Mongo pool | max 50 / min 5, 10 s server selection, heartbeats 10 s |
| Logging | structured JSON logger; morgan dev-only (off in production) |

## 9. Health checks & monitoring

```bash
curl -f http://127.0.0.1:5000/api/health          # → {"status":"OK",...}
curl -f https://api.clinic.example.com/api/hospital/public/info
```

Point uptime monitoring at `/api/health`; alert when failing 3 consecutive
checks. `pm2 monit` / `pm2 logs doctors-zone-api` for live diagnostics.
Logs are single-line JSON on stdout — ship with `pm2` log files or journald.

## 10. Restart / rollback

```bash
# Restart
pm2 reload doctors-zone-api        # zero-downtime for single instance traffic dips

# Rollback code
cd /opt/doctors-zone/backend
git checkout <previous-tag>
npm ci && npm run build
pm2 reload doctors-zone-api
```

Database rollbacks: restore the most recent dump (see BACKUP-RESTORE.md §2).
Migrations are idempotent and additive; re-running `migrate:erp` after a
rollback is safe.

## 11. Known limitations (documented debt)

- Rate-limit counters are in-memory — they reset on restart and are per-instance.
  Acceptable for one hospital / one API instance.
- Telegram polling runs inside the API process — exactly **one** API instance may
  run per bot token, otherwise updates are consumed twice.
- Remaining `npm audit` findings (cloudinary 1.x, nodemailer 6.x) require major
  version upgrades — see final audit report before scheduling them.
