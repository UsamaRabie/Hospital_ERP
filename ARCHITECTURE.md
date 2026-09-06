# Architecture — Doctor Zone ERP

Single-hospital Hospital Management ERP. MERN: Next.js 14 (App Router, TS, Tailwind, shadcn-style UI) + Express/TypeScript + MongoDB/Mongoose + Socket.IO + Telegram bot.

```
backend/src/
  config/        env validation, database pool, cloudinary, nodemailer
  constants/     permissions catalog (RBAC single source)
  controllers/   HTTP layer only — parse, authorize (middleware), delegate, respond
  services/      domain logic — appointmentEngine, stateMachine, notificationService, auditService
  models/        Mongoose schemas + business-critical indexes
  middleware/    auth (JWT+permission), validate (express-validator),
                 rateLimiter, pagination clamp, errorHandler
  routes/        thin routers, permission-gated
  utils/         telegramBot, socket, logger (+fireAndForget), pagination, helpers
  errors/        AppError + typed factories
frontend/src/
  app/           route pages by role (/admin, /reception, /doctor, /accountant, patient pages)
  lib/           axios api client, permissions matrix, socket client, debounce hook
  components/    ui primitives + shared layout/pagination/charts
  store/         redux (auth slice)
  types/         shared API types
```

## Layering rule

`route → permission middleware → controller → service → model`
Controllers never contain scheduling math or transition rules; those live in services and are unit-tested.

## Availability engine (single source of truth)

- `DoctorSchedule` (weekly template: days → working periods + breaks, slotDuration) plus dated `ScheduleException` (leave/holiday/custom hours).
- Slots are **computed on read** by `services/appointmentEngine.getRangeAvailability(doctorId, startDate, days)`. Nothing is pre-generated or stored.
- Booking goes through `createAppointmentInSlot()`: recompute slots → assert requested start ∈ open slot → create. Race safety from the DB partial unique index `{doctor,date,startTime}` (active statuses only), surfaced as `E11000` → friendly 400.
- Exceptions override the weekly template for their date range.

## Appointment lifecycle

State machine (`services/stateMachine.ts`) declares every allowed transition with the permission it requires:

```
pending ──approve──▶ confirmed ──checkin──▶ checked_in ──start──▶ in_consultation ──complete──▶ completed
   │                    │  │                                    │
   └──reject──▶ rejected │  └────noshow──▶ no_show             ▼
   └────────cancel──▶ cancelled ◀────── (from pending/confirmed/rescheduled/checked_in)
reschedule: pending/confirmed → rescheduled (new slot request)
```

Doctors hold ONLY `MEDICAL_RECORDS_CREATE` → they can never approve/reject/cancel/check-in; they own the clinical path exclusively. Reception/admin hold the operational transitions.

## RBAC

Roles: `patient, doctor, receptionist, nurse, staff, accountant, hospital_admin, super_admin`.
Permissions are a flat catalog in `constants/permissions.ts`; every mutating route is gated by `requirePermission(...)`. Sensitive grants:

- `SALARIES_VIEW / SALARIES_MANAGE` → accountant, hospital_admin only (doctors excluded everywhere).
- `APPOINTMENTS_APPROVE / REJECT / CHECKIN / NOSHOW` → reception/admin only.
- Schedule management (`DOCTORS_SCHEDULE_MANAGE`) via `/api/doctors-admin/*`.

## Financial integrity

Every completed visit produces one `FinancialTransaction` (revenue) linked to its appointment (`unique sparse index` on `appointment` = idempotency). Expenses are separate docs. All dashboards/reports read from aggregation pipelines over these two collections — no counters to drift.

## Audit trail

`AuditLog`: capped collection (500k docs / 100MB), append-only enforced at schema level, indexed `{createdAt}`, `{action, createdAt}`, `{actorRole, createdAt}`. Written through `auditService.logAudit(req, …)` on sensitive actions (medical record views, doctor admin ops, financial ops).

## Realtime & external integrations

- Socket.IO rooms == user ids; handshake requires JWT; server joins rooms itself. REST is authoritative: message send persists then emits `newMessage` to the receiver room. Clients may emit typing indicators only.
- Telegram bot is outbound-only (reminders, prescription delivery, cancel notices). External sends go through `fireAndForget` — they can log failures but never fail requests.
- Reminders (24h / 1h before) run on node-cron inside the API process (single-instance deployment assumption).

## Concurrency & consistency notes

- Double booking: guarded at DB level (see above). No advisory locks needed at this scale.
- Slot computation is deterministic from schedule + appointments of that day; conflicts surface as `conflictReason` per slot rather than hidden slots.
- MRN generation uses a counted retry on duplicate-key collision (no counter collection to keep consistent).

## Environments

`.env` (backend): `MONGODB_URI`, `JWT_SECRET` (≥32 chars in prod), `PORT`, `FRONTEND_URL`, cloudinary/telegram/gemini credentials. Missing criticals abort boot via `config/env.ts`.
Scripts: `npm run dev | build | start | test | seed | migrate:erp` (backend); `npm run build` (frontend).
