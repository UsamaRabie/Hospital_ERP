# QA coverage (defensive functional QA, demo data only)

## Bootstrap a local demo
1. `npm run install:all`; `cp backend/.env.example backend/.env`.
2. Start MongoDB on 127.0.0.1:27017 (or `npm i mongodb-memory-server` and start one with dbName `doctors-zone`).
3. `cd backend && MONGODB_URI=mongodb://127.0.0.1:27017/doctors-zone SEED_PASSWORD=Demo@12345 npm run seed`, then `npx tsc && node dist/server.js`.
4. `cd frontend && cp .env.local.example .env.local && npm run build && npx next start -p 3000`.
Accounts: admin@example.com / ChangeMe@12345 (from .env), the rest @test.com with SEED_PASSWORD.

## Automated checks
- `node backend/tests/role-matrix.js` (API guards, 534 routes x 13 roles)
- `npm run test:booking`, `npm run test:decimal` (backend)
- `node backend/tests/flow-reception-to-billing.js` (cross-role flow, needs running backend)
- `backend/tests/crawl-pages-by-role.js` (puppeteer-core + Chrome; logs in as each role, opens every menu page)

## Matrix
| Batch | Status |
|---|---|
| Page loads, 13 roles | done |
| API permission matrix | done, 0 problems |
| Reception -> doctor -> invoice -> cashier -> patient/accountant | done, 37 checks |
| Lab / radiology orders and results across roles | not started |
| Pharmacy dispense and stock | not started |
| Insurance claim lifecycle | not started |
| Inpatient admit / transfer / discharge | not started |
| Procurement PO to receipt to supplier invoice | not started |
| HR leave request and approval | not started |
| Mobile layouts | partial (no overflow on 2 reception screens) |
| Auth controller / CSRF / rate limit static review | not started |
