# Scalability — Doctor Zone ERP

Target scale: one hospital, tens of thousands of patients, hundreds of thousands of appointments/messages/audit entries, 2–4 app instances. The stack is deliberately boring: modular monolith + MongoDB + in-process cron. No Redis/Kafka/queues until a measured need exists.

## Database access patterns → indexes

| Query | Index |
|---|---|
| Slot computation for a doctor/day | `{doctor:1, date:1}` (+ unique partial `{doctor,date,startTime}`) |
| Patient history & "my appointments" | `{patient:1, date:-1}` |
| Daily queues / status boards | `{status:1, date:1}`, `{source:1, status:1}` |
| Conversation inbox (either direction, newest) | `{sender:1, createdAt:-1}`, `{receiver:1, createdAt:-1}` |
| Audit page filters | `{createdAt:-1}`, `{action:1, createdAt:-1}`, `{actorRole:1, createdAt:-1}` |
| Financial reports | `{type:1, transactionDate:-1}`, unique sparse `{appointment:1}` |
| Patient directory | `{createdAt:-1}`, `{'user.phone':1}` |

## Pagination

- Global clamp middleware on `/api`: `page ≥ 1`, `1 ≤ limit ≤ 100` before any controller runs; controllers keep their own sensible defaults.
- Every list response carries `{page, limit, total, pages}` meta; the frontend `<Pagination>` component consumes it.
- Deep-pagination note: at >100k docs per collection and page depth where skip gets expensive (>~500 pages), switch admin exports to range queries (`_id < lastId`) — documented, not needed yet.

## Aggregations over application-side loops

All dashboards/reports (`adminController`, `dashboardController`, `financeController`, `auditController.getAuditLogStats`) use `$group` pipelines with bounded lookups. Known-good patterns to preserve:
- counts via `countDocuments(filter)` in `Promise.all`
- per-period money via `$group {type, period}` then name-resolution batched with one `find({_id:{$in}})`.

## N+1 discipline

Fixed during review: notification fan-out (single `find({_id:{$in}})` map), telegram cancel flow (populated lookup instead of per-row fetch), message create (in-place populate). Rule of thumb: **one populate beats N findByIds; one $in beats N populates.**

## Payload hygiene

List endpoints project only displayed fields (`select('name avatar …')`). Message/prescription bodies are size-capped at the schema level (2000 chars). JSON body limited to 1mb.

## Caching posture

Intentionally none today (correctness first). Natural next steps when read load justifies it, in order:
1. In-process TTL cache for hot reference data (departments/specialties/settings) — they change rarely.
2. Availability results are cheap to recompute; cache only if profiling says so.
No distributed cache until multi-instance memory pressure is measured.

## Background work

External I/O (Telegram/email) is fire-and-forget with logged failures. Cron reminders live in-process — **if you scale past one API instance, either enable MongoDB change-stream-based locking or move reminders to a dedicated worker**; otherwise reminders duplicate.

## Socket.IO

Rooms are user-scoped; horizontal scaling beyond one instance requires the socket.io Redis adapter *only if* cross-instance delivery matters (it does once you run >1 instance behind an LB). Documented decision point, not needed at target scale.

## Frontend

- recharts (~400KB) dynamically imported on the two analytics/report pages.
- Search inputs debounced 300ms (`useDebouncedValue`) — no request storms.
- Server-driven pagination on heavy lists (shared `<Pagination>`).
- Next.js App Router keeps most role dashboards static-shell + client data fetch; shared JS ≈ 88KB.

## Capacity signals to watch (add before you need them)

| Signal | Threshold | First lever |
|---|---|---|
| p95 API latency | >300ms sustained | Missing index? Check `explain()` before adding infra |
| Mongo connections | >80% pool (50) | Raise `maxPoolSize`; only then consider replica set routing |
| Reminder cron duration | >30s | Move to worker process |
| Audit capped collection churn | losing <7 days | Raise cap size/max |
| Any single collection | >5M docs | Revisit deep pagination + archiving policy |

## Explicit non-goals (until proven necessary)

Microservices, message brokers, Redis, Kubernetes, CQRS, GraphQL. The system is a single-hospital ERP; every added moving part must pay for itself in measured pain removed.
