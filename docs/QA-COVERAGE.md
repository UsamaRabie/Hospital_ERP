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
- `node backend/tests/csrf.js` (cookie writes must carry the double-submit token; fail closed)
- `node backend/tests/flow-reception-to-billing.js`, `flow-diagnostics.js`, `flow-pharmacy.js`, `flow-procurement.js` (cross-role flows, need a running backend)
- `backend/tests/crawl-pages-by-role.js` (puppeteer-core + Chrome; logs in as each role, opens every menu page)
- `node backend/tests/ui-check.js` with TARGETS set (page check per role and viewport)

## Matrix
| Batch | Status |
|---|---|
| Page loads, 13 roles | done |
| API permission matrix | done, 0 problems |
| Reception -> doctor -> invoice -> cashier -> patient/accountant | done, 37 checks |
| Lab / radiology orders and results across roles | done, 35 checks (backend/tests/flow-diagnostics.js) |
| Pharmacy dispense and stock | done, 15 checks (backend/tests/flow-pharmacy.js) |
| Insurance claim lifecycle | done, part of 25 checks (backend/tests/flow-insurance-inpatient.js) |
| Inpatient admit / transfer / discharge | done, part of 25 checks (backend/tests/flow-insurance-inpatient.js) |
| Procurement PO to receipt to supplier invoice | done, 23 checks (backend/tests/flow-procurement.js) |
| HR leave request and approval | done, part of 21 checks (backend/tests/flow-hr-treasury-accounting.js) |
| Booking, leave and invoice payment in the browser | done (ui-flow-booking.js, ui-flow-hr-leave.js, ui-flow-invoice-payment.js) |
| Admin user creation from the UI | done (backend/tests/ui-flow-admin-create-user.js) |
| Insurance claim creation from the UI | done (backend/tests/ui-flow-insurance-claim.js) |
| Mobile layouts | 14 pages checked at 390px, no overflow, no bad text (backend/tests/ui-check.js) |
| Auth controller / CSRF / rate limit static review | done (static); CSRF fail-closed verified by test, 8 checks |

## Full menu sweep (round one, final)

Every sidebar/page link each role sees, opened at desktop (1366x850) and mobile (390x844), watching for
console errors, page errors, API responses >= 400, unexpected redirects, blank pages, raw `undefined`/`NaN`/
`Invalid Date` text and horizontal overflow. Driven by `backend/tests/ui-menu-sweep.js`
(`ONLY=<role> BUDGET=<seconds> node ui-menu-sweep.js`, resumable through /tmp/sweep-progress.json).

| Role | Pages | Checks (desktop+mobile) | Flagged |
| --- | --- | --- | --- |
| hospital_admin | 64 | 128 | 0 |
| doctor | 9 | 18 | 0 (after fix) |
| patient | 9 | 18 | 0 |
| receptionist | 16 | 32 | 0 |
| accountant | 41 | 82 | 0 |
| nurse | 12 | 24 | 0 |
| pharmacist | 9 | 18 | 0 |
| lab_technician | 14 | 28 | 0 |
| radiology_technician | 13 | 26 | 0 |
| insurance_officer | 8 | 16 | 0 |
| inventory_manager | 6 | 12 | 0 |
| procurement_officer | 14 | 28 | 0 |
| cashier | 7 | 14 | 0 |

Two defects came out of the sweep and are fixed: the doctor dashboard's "today's appointments" card linked to
the patient route /appointments (bounced the doctor back to their dashboard) and the header dashboard link for
doctors pointed at /dashboard instead of /doctor/dashboard.
