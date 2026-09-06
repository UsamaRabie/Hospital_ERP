# Backup & Restore Guide — Dr. Zone ERP (Single-Hospital Deployment)

Target: single MongoDB replica/instance + one Node API. No cloud backup
infrastructure is provisioned by this document — schedule the commands below
with whatever scheduler the hospital already trusts (cron, Windows Task
Scheduler, managed snapshots).

> **Rule of thumb for medical data:** at minimum one daily full backup,
> retained off-server, with restore rehearsals every quarter.

---

## 1. Backing up MongoDB

### Logical backup (mongodump)

```bash
# Full dump of the application database
mongodump \
  --uri="mongodb://USER:PASS@127.0.0.1:27017/doctors-zone?authSource=admin" \
  --out=/backups/doctors-zone/$(date +%F-%H%M)
```

Windows PowerShell equivalent:

```powershell
& "C:\Program Files\MongoDB\Server\7.0\bin\mongodump.exe" `
  --uri="mongodb://USER:PASS@127.0.0.1:27017/doctors-zone?authSource=admin" `
  --out="D:\backups\doctors-zone\$(Get-Date -Format 'yyyy-MM-dd-HHmm')"
```

Notes:
- Never place the connection string in a script that is committed to git.
  Read it from an environment variable or a root-only config file.
- `--oplog` may be added when dumping a replica set for point-in-time
  consistency during traffic.
- The database is small enough (< ~1 GB for years of clinical records) that
  logical dumps complete in seconds; run them live without stopping the app.

### What to back up besides the database

| Item | Location | Why |
|---|---|---|
| `.env` | `backend/.env` | secrets/config (store **encrypted**, separately from dumps) |
| Uploaded files | Cloudinary (hosted) — no local copies by default | attachments/lab files |
| Deployed build output | `backend/dist` (rebuildable) — optional |

## 2. Restoring MongoDB

```bash
# Restore into a CLEAN database (drop first to avoid mixing data)
mongorestore \
  --uri="mongodb://USER:PASS@127.0.0.1:27017/?authSource=admin" \
  --drop \
  --nsInclude="doctors-zone.*" \
  /backups/doctors-zone/2026-08-23-0200/
```

- Stop the API (`pm2 stop doctors-zone-api`) before restoring in production,
  then start it again after verification.
- Restore into a **staging database first** when recovering from suspected
  corruption; promote only after validation passes.

## 3. Verifying a restored database

Run these checks against the restored instance before switching traffic:

```bash
# 1. Document counts per core collection are non-zero and plausible
mongosh --quiet --eval '
  const db = db.getSiblingDB("doctors-zone");
  ["users","patients","doctors","appointments","visits",
   "prescriptions","financialtransactions","auditlogs"]
    .forEach(c => print(c.padEnd(22), db[c].countDocuments({})));
'

# 2. Application-level integrity suite (orphan refs, duplicate bookings,
#    index presence) — point it at the restored DB and start the API on it
cd backend
MONGODB_URI="mongodb://.../doctors-zone" npm run test:e2e:full
```

Expected: E2E workflow passes end-to-end and `DB INTEGRITY RESULT: 24 passed`.
The integrity script explicitly verifies the critical indexes below exist.

## 4. Recovering the application

```bash
# 1. Provision/repair host (Node 20 LTS, MongoDB running)
# 2. Deploy code
git clone <repo> /opt/doctors-zone && cd /opt/doctors-zone/backend
npm ci
npm run build
cp /secure-restore/backend.env .env          # encrypted copy of env file

# 3. Migrate (idempotent; also repairs the visits unique index)
npm run migrate:erp

# 4. Seed ONLY on a brand-new installation (destroys nothing but adds demo users)
npm run seed

# 5. Start under the process manager
pm2 start dist/server.js --name doctors-zone-api --time
pm2 save

# 6. Smoke check
curl -f http://127.0.0.1:5000/api/health
```

## 5. Recovery objectives (reference values from load testing)

- Backup window: seconds (logical dump, ~160k documents ≈ <10 s)
- Restore window: minutes (mongorestore of same dataset)
- Verification window: ~3 min (E2E + integrity suites)
- RPO achievable with daily backups: ≤ 24 h — tighten by adding hourly
  mongodump or oplog tailing if the hospital requires it.
