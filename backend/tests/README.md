# tests

## role-matrix.js

Per-role API matrix. Mounts every router the way `src/server.ts` does, creates one
user per role, and calls every registered route once per role with a real JWT.

Expected access comes from the guards actually attached to each route, read from
Express's own stack (`requirePermission`, `requireAnyPermission`, `authorize` are
tagged as the stack is built), not from parsing route source. Each verdict says
which of those guards answered.

```
cd backend
npx tsc                          # the matrix runs the compiled dist/
npm i -D mongodb-memory-server   # or export MONGODB_URI and skip this
node tests/role-matrix.js
```

Env: `MONGODB_URI` (use a disposable database instead of in-memory),
`MATRIX_OUT` (write every row as JSON), `ONLY_ROLE` (one role).

Verdicts:

| verdict | meaning |
|---|---|
| `allow/ok` | the role holds the required permission and the call was not refused |
| `deny/ok` | the role lacks it and was refused with 401/403 |
| `deny/pass` | the role lacks it and was **not** refused: a guard that does not bite |
| `allow/fail` | the role holds it and a guard refused anyway |
| `denied-in-handler` | no route guard; the 403 came from inside the handler |
| `allow/5xx` | the handler was reached and crashed |

What it cannot cover: anything a browser does. Form validation, modal and
multi-step flows, button ordering, rendering, file upload, and screens that
depend on one call succeeding before another are not exercised here. It proves
the API's per-role access, not that a screen works end to end.

## booking-flow.ts

The patient online-booking path, driven through the real controller
(`bookAppointment`) and the price handler, against in-memory Mongo. It builds a
patient, a doctor with a Mon-Sat schedule and a lunch break, and a CONSULTATION
service in the catalog, then checks the flow and the cases that must be refused.

```
cd backend
npm i -D mongodb-memory-server   # once
npm run test:booking
```

What it covers: the catalog price reaches the booking, the appointment records
the right patient, source, status and end time, the same slot cannot be booked
twice, times outside the working hours are refused, the doctor's day off and a
leave exception are refused, a suspended or unapproved doctor is refused,
missing fields and a user with no patient profile are refused, and changing the
catalog price moves the next booking without touching the earlier one.

Why it exists: the availability query spread a bare `{ $nin: [...] }` into the
`find()` document. Mongo rejects that at runtime, TypeScript accepted it, and
every booking path answered 500. Run this whenever the engine, the price lookup
or the booking controller changes.
