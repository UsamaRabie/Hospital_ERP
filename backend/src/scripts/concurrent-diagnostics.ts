/**
 * CONCURRENCY PROOF — Diagnostics (Phase 7)
 * ==========================================
 * Direct-service races against a real Mongo. Proves atomic guards survive
 * parallel abuse:
 *   - double-accept / double-perform / double-cancel: exactly one winner
 *   - finalize vs cancel race: mutually exclusive outcomes, no torn state
 *   - N parallel finalizes: exactly one; result final exactly once
 *   - N parallel amendments: exactly one version increment per round,
 *     versions array append-only with no gaps/duplicates
 *   - N parallel billings: ONE invoice (partial unique index), order
 *     billedInvoice points at the winner, ledger untouched by losers
 *
 * Standalone Mongo (no transactions): safety comes from the conditional
 * update filters themselves — same architecture as concurrent-payments.
 */
import mongoose from 'mongoose';
import User from '../models/User';
import Patient from '../models/Patient';
import Service from '../models/Service';
import Doctor from '../models/Doctor';
import DiagnosticOrder from '../models/DiagnosticOrder';
import DiagnosticResult from '../models/DiagnosticResult';
import Invoice from '../models/Invoice';
import FinancialTransaction from '../models/FinancialTransaction';
import {
  acceptOrder,
  amendResult,
  cancelOrder,
  collectSpecimen,
  createOrder,
  finalizeResult,
  invoiceFromOrder,
  markPerformed,
  submitResult,
} from '../services/diagnosticService';

const MONGO_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/doctors-zone';
const YEAR = new Date().getFullYear();

let pass = 0;
let fail = 0;
function check(name: string, cond: boolean, detail?: unknown): void {
  if (cond) {
    pass++;
    console.log(`   OK  ${name}`);
  } else {
    fail++;
    console.log(`   XX  ${name}${detail !== undefined ? ` -- ${JSON.stringify(detail).slice(0, 200)}` : ''}`);
  }
}

/* logAudit only touches req.user/ip and swallows its own errors */
const fakeReq = { user: { id: '0'.repeat(24), role: 'system', permissions: [] }, headers: {}, ip: '127.0.0.1' } as never;

async function main(): Promise<void> {
  await mongoose.connect(MONGO_URI);
  await Promise.all([
    User.syncIndexes(),
    Patient.syncIndexes(),
    Service.syncIndexes(),
    Doctor.syncIndexes(),
    DiagnosticOrder.syncIndexes(),
    DiagnosticResult.syncIndexes(),
    Invoice.syncIndexes(),
    FinancialTransaction.syncIndexes(),
  ]);
  console.log('\n========================================');
  console.log('  DIAGNOSTICS CONCURRENCY PROOF');
  console.log('========================================\n');

  const admin =
    (await User.findOne({ role: 'hospital_admin' })) ||
    (await User.create({ name: 'conc admin', email: `dia-conc-${Date.now()}@test.com`, password: '123456', role: 'hospital_admin' }));
  const adminActor = { id: String(admin._id), role: 'hospital_admin' as const };
  const tech =
    (await User.findOne({ role: 'lab_technician' })) ||
    (await User.create({ name: 'conc tech', email: `dia-tech-${Date.now()}@test.com`, password: '123456', role: 'lab_technician' }));
  const techActor = { id: String(tech._id), role: 'lab_technician' as const };

  const patUser =
    (await User.findOne({ email: 'patient@test.com' })) ||
    (await User.create({ name: 'conc patient', email: `dia-pat-${Date.now()}@test.com`, password: '123456', role: 'patient' }));
  const patient =
    (await Patient.findOne({ user: patUser._id })) ||
    (await Patient.create({ user: patUser._id, gender: 'male' }));

  const service =
    (await Service.findOne({ code: 'DIA_CONC_CBC', active: true })) ||
    (await new Service({ code: 'DIA_CONC_CBC', name: 'CBC concurrency', category: 'lab', defaultPrice: 77 } as never).save());

  const anyDoctor = await Doctor.findOne().select('_id');
  if (!anyDoctor) throw new Error('No doctor profile found — run seed first');
  const doctorProfileId = String(anyDoctor._id);

  const mkOrder = () =>
    createOrder(fakeReq, adminActor, {
      domain: 'lab',
      patientId: String(patient._id),
      doctorId: doctorProfileId,
      items: [{ serviceId: String(service._id) }],
    });

  const mkPerformedWithDraft = async (): Promise<string> => {
    const order = await mkOrder();
    await acceptOrder(fakeReq, techActor, String(order._id));
    await markPerformed(fakeReq, techActor, String(order._id));
    await submitResult(fakeReq, techActor, String(order._id), {
      values: [{ name: 'Hb', valueNumeric: 13, unit: 'g/dL', refLow: 12, refHigh: 16 }],
    });
    return String(order._id);
  };

  /* ---------- 1) pairwise transitions ---------- */
  console.log('> RACE GROUP 1 -- state machine exclusivity');

  async function raceAccept() {
    const order = await mkOrder();
    const results = await Promise.allSettled([
      acceptOrder(fakeReq, techActor, String(order._id)),
      acceptOrder(fakeReq, adminActor, String(order._id)),
    ]);
    const wins = results.filter((r) => r.status === 'fulfilled').length;
    const doc = await DiagnosticOrder.findById(order._id);
    check('double-accept: one winner, accepted once', wins === 1 && doc?.status === 'accepted' && !!doc.acceptedAt, { wins, s: doc?.status });
  }

  async function racePerform() {
    const order = await mkOrder();
    await acceptOrder(fakeReq, techActor, String(order._id));
    const results = await Promise.allSettled([
      markPerformed(fakeReq, techActor, String(order._id)),
      markPerformed(fakeReq, adminActor, String(order._id)),
    ]);
    const wins = results.filter((r) => r.status === 'fulfilled').length;
    const doc = await DiagnosticOrder.findById(order._id);
    check('double-perform: performedAt stamped exactly once', wins === 1 && !!doc?.performedAt && doc.status === 'in_progress', { wins });
  }

  async function raceCancelVsFinalize() {
    const orderId = await mkPerformedWithDraft();
    const results = await Promise.allSettled([
      finalizeResult(fakeReq, techActor, orderId),
      cancelOrder(fakeReq, adminActor, orderId, 'سباق الإلغاء'),
    ]);
    const fulfilled = results.filter((r) => r.status === 'fulfilled').length;
    const doc = await DiagnosticOrder.findById(orderId);
    const result = await DiagnosticResult.findOne({ order: orderId });
    /* Exactly one side-effect survives: either completed+final or cancelled+draft */
    const consistent =
      (doc?.status === 'completed' && result?.status === 'final') ||
      (doc?.status === 'cancelled' && result?.status === 'draft');
    check('finalize-vs-cancel: mutually exclusive, no torn state', fulfilled === 1 && consistent, { fulfilled, os: doc?.status, rs: result?.status });
  }

  await raceAccept();
  await racePerform();
  await raceCancelVsFinalize();

  /* ---------- 2) N-way finalize ---------- */
  console.log('> RACE GROUP 2 -- N-way finalize');
  {
    const orderId = await mkPerformedWithDraft();
    const attempts = Array.from({ length: 6 }, (_, i) =>
      i % 2 ? finalizeResult(fakeReq, techActor, orderId) : finalizeResult(fakeReq, adminActor, orderId)
    );
    const results = await Promise.allSettled(attempts);
    const wins = results.filter((r) => r.status === 'fulfilled').length;
    const result = await DiagnosticResult.findOne({ order: orderId });
    const doc = await DiagnosticOrder.findById(orderId);
    check('6 parallel finalizes: exactly ONE winner', wins === 1, wins);
    check('result finalized once with clean order state', result?.status === 'final' && result.currentVersion === 1 && result.versions.length === 1 && doc?.status === 'completed', {
      rs: result?.status,
      cv: result?.currentVersion,
      vl: result?.versions.length,
    });
  }

  /* ---------- 3) N-way amendments ---------- */
  console.log('> RACE GROUP 3 -- N-way amendments');
  {
    const orderId = await mkPerformedWithDraft();
    await finalizeResult(fakeReq, techActor, orderId);

    /* Round A: six simultaneous amendments — exactly one v2 */
    const roundA = await Promise.allSettled(
      Array.from({ length: 6 }, (_, i) => amendResult(fakeReq, techActor, orderId, `سبب سباق ${i}`, {}))
    );
    const winsA = roundA.filter((r) => r.status === 'fulfilled').length;
    let result = await DiagnosticResult.findOne({ order: orderId });
    check('round A (6 parallel): one winner, currentVersion=2', winsA === 1 && result?.currentVersion === 2 && result.versions.length === 2, { winsA, cv: result?.currentVersion });

    /* Round B: three sequential-safe amendments after reload — versions chain 3,4 */
    await amendResult(fakeReq, adminActor, orderId, 'تعديل متتابع ٣', {});
    await amendResult(fakeReq, adminActor, orderId, 'تعديل متتابع ٤', {});
    result = await DiagnosticResult.findOne({ order: orderId });
    const versionsOk = result!.versions.every((v: { version: number }, i: number) => v.version === i + 1);
    check('sequential amendments chain without gaps/duplicates', result?.currentVersion === 4 && result.versions.length === 4 && versionsOk, { cv: result?.currentVersion });
    check('every amendment carries a reason (audit-grade)', result!.versions.slice(1).every((v: { amendmentReason?: string }) => !!v.amendmentReason && v.amendmentReason.length >= 3), null);
  }

  /* ---------- 4) N-way billing ---------- */
  console.log('> RACE GROUP 4 -- N-way billing bridge');
  {
    const beforeLedger = await FinancialTransaction.countDocuments();
    const orderId = await mkPerformedWithDraft();
    await finalizeResult(fakeReq, techActor, orderId);

    const attempts = Array.from({ length: 5 }, () => invoiceFromOrder(fakeReq, adminActor, orderId));
    const results = await Promise.allSettled(attempts);
    const oks = results.filter((r) => r.status === 'fulfilled').map((r) => (r as PromiseFulfilledResult<{ invoice: { _id: unknown }; existed: boolean }>).value);
    const uniqueInvoices = new Set(oks.map((o) => String(o.invoice._id)));
    const dbCount = await Invoice.countDocuments({ diagnosticOrder: orderId });
    const doc = await DiagnosticOrder.findById(orderId);
    const createdFresh = oks.filter((o) => !o.existed).length;

    check('5 parallel billings all resolve (winner or idempotent copy)', oks.length === 5, oks.length);
    check('exactly ONE distinct invoice across responses AND DB', uniqueInvoices.size === 1 && dbCount === 1, { uniq: uniqueInvoices.size, db: dbCount });
    check('exactly ONE caller created it; rest were copies', createdFresh === 1, createdFresh);
    check('order.billedInvoice points at THE invoice', String(doc?.billedInvoice) === [...uniqueInvoices][0], null);
    check('billing race left the ledger untouched (issue-time posting only)', (await FinancialTransaction.countDocuments()) - beforeLedger === 0, null);
  }

  /* ---------- 5) accession uniqueness under pressure ---------- */
  console.log('> RACE GROUP 5 -- specimen accession integrity');
  {
    const orders = await Promise.all(
      Array.from({ length: 8 }, () =>
        createOrder(fakeReq, adminActor, { domain: 'lab', patientId: String(patient._id), doctorId: doctorProfileId, items: [{ serviceId: String(service._id) }] })
      )
    );
    await Promise.all(orders.map((o) => acceptOrder(fakeReq, techActor, String(o._id))));
    const specimens = await Promise.all(orders.map((o) => collectSpecimen(fakeReq, techActor, String(o._id), { type: 'EDTA' })));
    const accessions = specimens.map((s) => s.specimen!.accessionNumber);
    const unique = new Set(accessions);
    check('8 parallel specimen registrations get UNIQUE accessions', unique.size === 8, accessions.join(','));
    check('accessions share the counter sequence format', accessions.every((a) => new RegExp(`^ACC-${YEAR}-\\d{6}$`).test(a)), accessions[0]);
  }

  console.log('\n========================================');
  console.log(`  RESULT: ${pass} passed, ${fail} failed`);
  console.log('========================================\n');
  process.exit(fail === 0 ? 0 : 1);
}

main()
  .catch((e) => {
    console.error('FATAL:', e);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect();
  });
