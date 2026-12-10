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

## Shared-network request budgets (second pass)

Found in the second pass: the per-IP login budget was 20 per 15 minutes. A hospital's staff all reach the
server from one address, so a shift handover locked the whole shift out for 15 minutes with "محاولات دخول
كثيرة جداً". Brute-force protection was never the per-IP limiter's job here: the login controller already
locks an account after 10 failed attempts for 15 minutes, and a locked account answers exactly like a wrong
password so it never confirms which addresses exist.

Per-IP ceilings raised to fit a shared address, with the account lockout left in charge of brute force:

| Limiter | Before | After |
| --- | --- | --- |
| login | 20 / 15 min | 300 / 15 min |
| all API traffic | 600 / 15 min | 5000 / 15 min |
| public booking reads | 40 / 10 min | 600 / 10 min |
| appointment creation | 40 / 10 min | 200 / 10 min |
| staff messages | 30 / 10 min | 200 / 10 min |

Password reset (10/hour) and registration (10/hour) are unchanged.

`backend/tests/login-limits.js` covers it: 39 sign-ins across the demo staff from one address must all
succeed with no 429, twelve wrong passwords on one account must all be refused, and the correct password
must be refused while that account is locked.

## Second pass, clean run on the pushed revision

Run against f136921 (the login-budget fix) on freshly seeded demo data. Everything green, nothing new found:

| Suite | Result |
| --- | --- |
| reception to billing | 37/37 |
| diagnostics | 35/35 |
| pharmacy | 15/15 |
| procurement | 23/23 |
| insurance and inpatient | 25/25 |
| HR treasury accounting | 21/21 |
| admin nurse portal | 23/23 |
| booking | 24/24 |
| decimal serialisation | 16/16 |
| permission matrix | 534 routes, 13 roles, 6942 calls, 0 problems |
| login limits (new) | 7/7 |
| browser: booking, leave, claim, invoice payment, admin user, goods receipt | all reached their 201 / success toast |
| menu sweep, 13 roles, desktop + mobile | 209 role-pages, 418 checks, 0 flagged |

Running the browser scripts from `backend/tests` needs puppeteer-core, which the backend does not depend on.
Point NODE_PATH at a puppeteer install, for example `NODE_PATH=/tmp/mongo/node_modules node tests/ui-flow-booking.js`,
or `npm i -D puppeteer-core` in backend/ first.

