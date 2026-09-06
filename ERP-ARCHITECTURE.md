# Dr. Zone Hospital ERP — Architecture

> One installation = One hospital. No multi-tenancy. Arabic-first (RTL) with English support.

## 1. Roles & Permissions

### Roles

| Role | Purpose |
|---|---|
| `super_admin` | System owner/operator. System config, maintenance, bootstrap hospital admin, audit logs. No routine access to medical/financial data (least privilege). |
| `hospital_admin` | Highest operational role: hospital settings, structure, doctors, employees, schedules, leave, finance, reports. |
| `accountant` | Finance staff: revenue/expense entry, salaries, reports (`finance.view`, `salaries.view`). |
| `receptionist` | Front desk: patient search/create, booking, approve/reject/confirm/cancel/reschedule/check-in/no-show. No finance, no medical editing. |
| `nurse` | Clinical support: view schedule/appointments, check-in assist. No approvals, no finance. |
| `doctor` | Clinical care only: own schedule (read), own appointments, authorized patients, consultations, prescriptions. |
| `patient` | Self-service: browse public site, book, manage profile, own records/prescriptions/notifications/telegram. |
| `staff` (legacy) | Doctor assistant from previous version — treated as doctor-scoped viewer until migrated to nurse/receptionist. |

Legacy alias: role `admin` is accepted at auth time and normalized to `hospital_admin`.

### Permission catalog (backend source of truth: `constants/permissions.ts`)

```
appointments.view / create / update / approve / reject / cancel / reschedule / checkin / noshow
patients.view / search / create / update
medical_records.view / create / update
prescriptions.view / create
doctors.view / create / update / deactivate / schedule.manage / leave.manage
employees.view / create / update
salaries.view / manage        finance.view / manage / reports
hospital.settings.manage      departments.manage      specialties.manage      branches.manage
audit.view                    users.manage            roles.manage
```

`ROLE_PERMISSIONS` maps each role to its set; `requirePermission('...')` middleware enforces on every sensitive route. Frontend mirrors the catalog in `lib/permissions.ts` for nav/UI gating — the backend remains the security boundary.

## 2. Domain Model

```
HospitalSettings (singleton)
Branch --< Department --< Specialty --< Doctor >-- User(1:1)
Branch --< Appointment >-- Patient >-- User(1:1)
Doctor --< DoctorSchedule  (weekly template: per-day working periods + breaks)
Doctor --< ScheduleException (leave | vacation | disabled_date | temp_schedule)
Appointment --< Visit (consultation) --< Prescription(itemized)
Patient (embedded legacy history/labs/chronic/family retained)
Employee >-- User(optional) ; Salary >-- Employee ; Expense ; FinancialTransaction(revenue|expense)
Notification ; Message ; Review ; AuditLog (append-only)
```

Key indexes:
- `Appointment`: unique partial `{doctor, date, startTime}` where status not in {cancelled, rejected, no_show} — DB-level double-booking guard.
- `Patient`: `{phone}`, `{nationalId}` sparse; `{mrn}` unique sparse.
- `Doctor`: `{department, specialty, branch, isActive}`; `Specialty`: `{department}`.
- `AuditLog`: `{actor, createdAt}`, `{action}`.
- `Visit`: `{patient, createdAt}` desc; `Prescription`: `{patient}`, `{visit}`.

## 3. Appointment State Machine

```
PENDING --approve--> CONFIRMED --check-in--> CHECKED_IN --start--> IN_CONSULTATION --complete--> COMPLETED
   |--reject--> REJECTED                 |--no-show--> NO_SHOW
   |--cancel--> CANCELLED
   |--reschedule--> RESCHEDULED (+ linked new appointment)
CONFIRMED --cancel/reschedule--> ...
```

Transitions enforced by `services/stateMachine.ts`; every status route passes through it with the caller's permission. Doctors hold ONLY `CHECKED_IN -> IN_CONSULTATION -> COMPLETED`. Telegram cancellation callbacks reuse the same transition service.

Booking sources: `online` (patient self), `reception` (front desk walk-in/phone). Same engine, same collection.

## 4. Appointment Engine (`services/appointmentEngine.ts`)

Slot computation for `(doctorId, date)`:
1. Load `HospitalSettings` (working days, timezone, slot policy).
2. Load doctor's `DoctorSchedule` template -> working periods for that weekday; subtract break periods.
3. Apply `ScheduleException` for that date: leave/vacation/disabled gives zero slots; temp_schedule replaces template.
4. Generate candidate slots at `slotDuration` intervals within each period.
5. Subtract booked slots: appointments in active statuses (unique-index protected).
6. Subtract past times (today) and enforce min-lead-time policy.

Creation is atomic: insert relies on the unique partial index; on duplicate-key error the API returns "slot no longer available". Legacy doctors without a schedule fall back to their old embedded `workingHours` template so existing bookings keep working.

Leave creation returns the list of affected future appointments (active statuses) for reception/admin resolution — nothing is auto-deleted.

## 5. Medical Records & Consultation

- Patient-centric record = Patient profile + Visits timeline + Prescriptions + legacy embedded history.
- Visit fields: appointment, doctor, patient, chiefComplaint, symptoms, diagnosis, clinicalNotes, treatmentPlan, followUpDate, followUpInstructions, vitals, attachments. Created only by the assigned doctor during CHECKED_IN/IN_CONSULTATION.
- Completing consultation requires a Visit; completing also marks appointment COMPLETED via state machine.
- Every write is audit-logged (`medical_records.create/update`, actor, ip).

## 6. Prescriptions & Telegram (preserved)

- New `Prescription` model (patient, doctor, appointment, visit, items[{medication,dosage,frequency,duration,instructions}], notes).
- Creation flow: doctor saves -> patient in-app notification -> Telegram message (existing bot senders reused; new prescription formatter added alongside legacy `sendTreatmentMessage`).
- Telegram linking (short-lived single-use tokens), cancel-with-confirm callback flow, ownership verification: unchanged.

## 7. Notifications Architecture

`services/notificationService.ts` exposes `notify({userIds, type, title, message, relatedId, channels})`:
- channels resolved per user + settings: `in_app` (always; creates Notification doc + socket emit), `telegram` (if linked), `email` (if configured), `sms` (interface stub, provider-ready).
- Used by appointment transitions, prescription creation, leave impacts, admin broadcasts.

## 8. Financials

- Revenue source of truth: completed appointments (`amount`) aggregated into `FinancialTransaction` entries on completion (type=revenue) + manual transactions.
- Expenses: operational categories; Salaries: monthly records per employee with payment status.
- Reports endpoint (permission `finance.reports`): totals, daily/monthly/yearly series, by department/specialty/doctor/branch, net result.
- Doctors/receptionists/patients have zero finance permissions; all finance routes double-check server-side.

## 9. Audit Logging

`services/auditService.ts` -> AuditLog{actor, role, action, resource, resourceId, ip, userAgent, metadata, createdAt}. Hooked into: login success/failure, patient record access (doctor views), medical record writes, prescriptions, appointment approve/reject/cancel/checkin/no-show, doctor/employee creation, salary view/create, finance report access, settings changes, permission/user management. Append-only; readable by super_admin/hospital_admin; never editable/deletable via API.

## 10. Hospital Settings

Single `HospitalSettings` doc: name(nameEn), logo, contact info, address, workingHours per weekday, defaultSlotDuration, cancellationPolicy(hours + text), reschedulePolicy, notification toggles, timezone, currency. Public GET returns safe subset (name, logo, contact, address, workingHours, timezone, currency); full doc managed under `hospital.settings.manage`.

## 11. Security Hardening

- helmet, global rate limit + stricter auth rate limit, mongo-sanitize, hpp.
- Input validation via express-validator chains on new/mutating endpoints.
- IDOR guards: doctors only open patients with an appointment relationship or sharedWith grant (existing logic preserved and reused for visits/prescriptions); patients strictly scoped to own docs.
- JWT payload carries id+role; permissions always re-derived server-side per request.
- Uploads restricted (Cloudinary whitelist) as before; no medical data in URLs/logs; error handler scrubs stack traces outside development.

## 12. Frontend Structure (evolution)

- Public: home, about, departments, doctors list/detail with availability calendar; login gate only at booking confirm.
- `/dashboard` stays role-aware; new areas: `/reception/*` console, `/admin/*` extended (structure, doctors CRUD+schedule+leave, employees, salaries, expenses, finance, settings, audit), doctor gets queue + consultations + prescriptions; earnings page removed for doctors.
- RBAC mirrored client-side via `lib/permissions.ts` + Sidebar filtering; middleware.ts updated so public browsing works while protecting dashboards.

## 13. Deployment Model

Independent install per hospital: own env vars (DB URI, JWT secret, Telegram token, Cloudinary, SMTP), own database, seeded once (super_admin + hospital_admin + structure). Migration script idempotent for upgrades from the legacy booking app.
