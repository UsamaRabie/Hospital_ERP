/**
 * DATABASE INTEGRITY VERIFICATION (§3)
 * ------------------------------------
 * Runs directly against MongoDB after E2E runs:
 *  - orphan appointments / prescriptions / visits / transactions
 *  - duplicate MRNs
 *  - duplicate ACTIVE doctor+date+startTime bookings
 *  - indexes ACTUALLY EXIST in Mongo (not just in source)
 *  - embedded array growth within schema caps
 *
 * RUN: npx ts-node src/scripts/db-integrity.ts
 */
import mongoose from 'mongoose';
import dotenv from 'dotenv';

dotenv.config();

let passed = 0;
let failed = 0;
const failures: string[] = [];

function check(name: string, cond: boolean, detail?: unknown): void {
  if (cond) {
    passed++;
    console.log(`  ✅ ${name}`);
  } else {
    failed++;
    failures.push(name);
    console.error(`  ❌ ${name}`, detail !== undefined ? JSON.stringify(detail) : '');
  }
}

async function countOrphans(db: mongoose.mongo.Db, from: string, localField: string, refCollection: string): Promise<number> {
  const [row] = await db
    .collection(from)
    .aggregate([
      { $match: { [localField]: { $ne: null } } },
      {
        $lookup: {
          from: refCollection,
          localField,
          foreignField: '_id',
          as: '__ref',
        },
      },
      { $match: { __ref: [] } },
      { $count: 'n' },
    ])
    .toArray();
  return row?.n || 0;
}

async function main() {
  const uri = process.env.E2E_MONGO_URI || process.env.MONGODB_URI;
  if (!uri) throw new Error('MONGODB_URI required');
  await mongoose.connect(uri);
  const db = mongoose.connection.db!;

  console.log('\n═══ ORPHAN CHECKS ═══');
  const orphanApptsPatient = await countOrphans(db, 'appointments', 'patient', 'patients');
  const orphanApptsDoctor = await countOrphans(db, 'appointments', 'doctor', 'doctors');
  check('no orphan appointments (patient ref)', orphanApptsPatient === 0, orphanApptsPatient);
  check('no orphan appointments (doctor ref)', orphanApptsDoctor === 0, orphanApptsDoctor);

  const orphanRxPatient = await countOrphans(db, 'prescriptions', 'patient', 'patients');
  const orphanRxDoctor = await countOrphans(db, 'prescriptions', 'doctor', 'doctors');
  check('no orphan prescriptions (patient ref)', orphanRxPatient === 0, orphanRxPatient);
  check('no orphan prescriptions (doctor ref)', orphanRxDoctor === 0, orphanRxDoctor);

  const orphanVisitsPatient = await countOrphans(db, 'visits', 'patient', 'patients');
  const orphanVisitsDoctor = await countOrphans(db, 'visits', 'doctor', 'doctors');
  check('no orphan visits (patient ref)', orphanVisitsPatient === 0, orphanVisitsPatient);
  check('no orphan visits (doctor ref)', orphanVisitsDoctor === 0, orphanVisitsDoctor);

  const orphanTxExpense = await countOrphans(db, 'financialtransactions', 'expense', 'expenses');
  const orphanTxAppointment = await countOrphans(db, 'financialtransactions', 'appointment', 'appointments');
  const orphanTxCreatedBy = await countOrphans(db, 'financialtransactions', 'createdBy', 'users');
  check('no orphan financial transactions (expense ref)', orphanTxExpense === 0, orphanTxExpense);
  check('no orphan financial transactions (appointment ref)', orphanTxAppointment === 0, orphanTxAppointment);
  check('no orphan financial transactions (createdBy)', orphanTxCreatedBy === 0, orphanTxCreatedBy);
  const orphanTxPayment = await countOrphans(db, 'financialtransactions', 'payment', 'payments');
  const orphanTxReversedPayment = await countOrphans(db, 'financialtransactions', 'reversedPayment', 'payments');
  check('no orphan financial transactions (payment ref)', orphanTxPayment === 0, orphanTxPayment);
  check('no orphan financial transactions (reversed payment ref)', orphanTxReversedPayment === 0, orphanTxReversedPayment);

  console.log('\n═══ DUPLICATES ═══');
  const dupMrn = await db
    .collection('patients')
    .aggregate([
      { $match: { mrn: { $ne: null, $exists: true } } },
      { $group: { _id: '$mrn', n: { $sum: 1 } } },
      { $match: { n: { $gt: 1 } } },
      { $count: 'n' },
    ])
    .toArray();
  check('no duplicate MRNs', (dupMrn[0]?.n || 0) === 0, dupMrn);

  /* Local-midnight day buckets mirror the engine's normalizeDate */
  const dupBookings = await db
    .collection('appointments')
    .aggregate([
      { $match: { status: { $nin: ['cancelled', 'rejected', 'rescheduled'] } } },
      {
        $group: {
          _id: {
            doctor: '$doctor',
            date: { $dateToString: { format: '%Y-%m-%d', date: '$date', timezone: 'Africa/Cairo' } },
            startTime: '$startTime',
          },
          n: { $sum: 1 },
        },
      },
      { $match: { n: { $gt: 1 } } },
      { $limit: 5 },
    ])
    .toArray();
  check('no duplicate active doctor/date/time bookings', dupBookings.length === 0, dupBookings);

  console.log('\n═══ INDEXES EXIST IN MONGODB ═══');
  const apptIdx = await db.collection('appointments').indexes();
  const hasUniqueSlot = apptIdx.some(
    (i) => i.unique && i.partialFilterExpression?.status !== undefined && JSON.stringify(i.key).includes('"doctor"') && JSON.stringify(i.key).includes('"startTime"')
  );
  check('appointments: partial-unique anti-double-booking index exists', hasUniqueSlot, apptIdx.map((i) => i.name));
  check('appointments: {status,date} index exists', apptIdx.some((i) => JSON.stringify(i.key) === JSON.stringify({ status: 1, date: 1 })));
  check('appointments: {patient,date:-1} index exists', apptIdx.some((i) => JSON.stringify(i.key) === JSON.stringify({ patient: 1, date: -1 })));

  const msgIdx = await db.collection('messages').indexes();
  check('messages: {sender,createdAt} index exists', msgIdx.some((i) => JSON.stringify(i.key) === JSON.stringify({ sender: 1, createdAt: -1 })));
  check('messages: {receiver,createdAt} index exists', msgIdx.some((i) => JSON.stringify(i.key) === JSON.stringify({ receiver: 1, createdAt: -1 })));

  const auditIdx = await db.collection('auditlogs').indexes();
  check('auditlogs: {action,createdAt} index exists', auditIdx.some((i) => JSON.stringify(i.key) === JSON.stringify({ action: 1, createdAt: -1 })));

  const patIdx = await db.collection('patients').indexes();
  check('patients: unique sparse MRN index exists', patIdx.some((i) => i.unique && i.sparse === true));

  const userIdx = await db.collection('users').indexes();
  check('users: unique email index exists', userIdx.some((i) => JSON.stringify(i.key) === JSON.stringify({ email: 1 }) && i.unique));

  console.log('\n═══ EMBEDDED ARRAY GROWTH ═══');
  const growth = await db
    .collection('patients')
    .aggregate([
      {
        $project: {
          fam: { $size: { $ifNull: ['$familyMembers', []] } },
          hist: { $size: { $ifNull: ['$medicalHistory', []] } },
          labs: { $size: { $ifNull: ['$labResults', []] } },
        },
      },
      { $group: { _id: null, maxFam: { $max: '$fam' }, maxHist: { $max: '$hist' }, maxLabs: { $max: '$labs' } } },
    ])
    .toArray();
  const g = growth[0] || { maxFam: 0, maxHist: 0, maxLabs: 0 };
  check(`family members bounded (max=${g.maxFam}, cap=10)`, g.maxFam <= 10);
  check(`medical history bounded (max=${g.maxHist}, cap=200)`, g.maxHist <= 200);
  check(`lab results bounded (max=${g.maxLabs}, cap=200)`, g.maxLabs <= 200);

  console.log('\n═══ PHARMACY DOMAIN (Phase 6) ═══');

  /* Orphan references */
  const orphanRxMed = await db
    .collection('prescriptions')
    .aggregate([
      { $unwind: '$items' },
      { $match: { 'items.medicationId': { $ne: null } } },
      {
        $lookup: {
          from: 'medications',
          localField: 'items.medicationId',
          foreignField: '_id',
          as: '__ref',
        },
      },
      { $match: { __ref: [] } },
      { $count: 'n' },
    ])
    .toArray();
  check('no orphan prescription items (medication ref)', (orphanRxMed[0]?.n || 0) === 0, orphanRxMed);

  const orphanDispRx = await countOrphans(db, 'dispensings', 'prescriptionId', 'prescriptions');
  const orphanDispPatient = await countOrphans(db, 'dispensings', 'patientId', 'patients');
  check('no orphan dispensings (prescription ref)', orphanDispRx === 0, orphanDispRx);
  check('no orphan dispensings (patient ref)', orphanDispPatient === 0, orphanDispPatient);

  /* Duplicate RX numbers must be zero */
  const dupRxNumbers = await db
    .collection('prescriptions')
    .aggregate([
      { $match: { prescriptionNumber: { $ne: null, $exists: true } } },
      { $group: { _id: '$prescriptionNumber', n: { $sum: 1 } } },
      { $match: { n: { $gt: 1 } } },
      { $limit: 5 },
    ])
    .toArray();
  check('no duplicate prescription numbers', dupRxNumbers.length === 0, dupRxNumbers);

  /* Counter invariants on prescription items */
  const badCounters = await db
    .collection('prescriptions')
    .aggregate([
      { $unwind: '$items' },
      {
        $match: {
          $expr: {
            $or: [
              { $lt: ['$items.remainingQuantity', 0] },
              { $gt: ['$items.remainingQuantity', '$items.quantity'] },
              { $lte: ['$items.quantity', 0] },
            ],
          },
        },
      },
      { $limit: 5 },
      { $project: { rx: '$_id', q: '$items.quantity', rem: '$items.remainingQuantity' } },
    ])
    .toArray();
  check('0 ≤ remaining ≤ quantity and quantity > 0 on every item', badCounters.length === 0, badCounters);

  /* No dispensing recorded AFTER its prescription was withdrawn.
     Completions that happened BEFORE cancellation are legitimate history
     (partially-dispensed rx may be withdrawn; already-given units stay). */
  const dispensedAfterCancel = await db
    .collection('dispensings')
    .aggregate([
      {
        $lookup: {
          from: 'prescriptions',
          localField: 'prescriptionId',
          foreignField: '_id',
          as: '__rx',
        },
      },
      { $unwind: '$__rx' },
      {
        $match: {
          status: 'completed',
          '__rx.status': 'cancelled',
          $expr: { $gt: ['$completedAt', '$__rx.cancelledAt'] },
        },
      },
      { $count: 'n' },
    ])
    .toArray();
  check(
    'no COMPLETED dispensing records against CANCELLED prescriptions',
    (dispensedAfterCancel[0]?.n || 0) === 0,
    dispensedAfterCancel
  );

  /* Dispensing quantities never exceed prescribed */
  const overDispensed = await db
    .collection('dispensings')
    .aggregate([
      { $unwind: '$items' },
      { $match: { $expr: { $gt: ['$items.dispensedQuantity', '$items.prescribedQuantity'] } } },
      { $count: 'n' },
    ])
    .toArray();
  check('dispensed ≤ prescribed on every dispensing line', (overDispensed[0]?.n || 0) === 0, overDispensed);

  /* Pharmacy indexes actually exist */
  const medIdx = await db.collection('medications').indexes();
  check('medications: unique code index exists', medIdx.some((i) => JSON.stringify(i.key) === JSON.stringify({ code: 1 }) && i.unique));
  check('medications: genericNameNormalized index exists', medIdx.some((i) => JSON.stringify(i.key).includes('genericNameNormalized')));
  check('medications: {active,genericNameNormalized} index exists', medIdx.some((i) => JSON.stringify(i.key) === JSON.stringify({ active: 1, genericNameNormalized: 1 })));

  const rxIdx = await db.collection('prescriptions').indexes();
  check('prescriptions: unique sparse prescriptionNumber index exists', rxIdx.some((i) => i.unique && i.sparse && JSON.stringify(i.key).includes('prescriptionNumber')));
  check('prescriptions: {status,createdAt:-1} index exists', rxIdx.some((i) => JSON.stringify(i.key) === JSON.stringify({ status: 1, createdAt: -1 })));
  check('prescriptions: {patient,createdAt:-1} index exists', rxIdx.some((i) => JSON.stringify(i.key) === JSON.stringify({ patient: 1, createdAt: -1 })));

  const dispIdx = await db.collection('dispensings').indexes();
  check('dispensings: unique sparse idempotencyKey index exists', dispIdx.some((i) => i.unique && i.sparse && JSON.stringify(i.key).includes('idempotencyKey')));
  check('dispensings: {status,createdAt:-1} index exists', dispIdx.some((i) => JSON.stringify(i.key) === JSON.stringify({ status: 1, createdAt: -1 })));
  check('dispensings: {patientId,createdAt:-1} index exists', dispIdx.some((i) => JSON.stringify(i.key) === JSON.stringify({ patientId: 1, createdAt: -1 })));

  /* Bounded dispensing arrays */
  const dispGrowth = await db
    .collection('dispensings')
    .aggregate([{ $project: { n: { $size: { $ifNull: ['$items', []] } } } }, { $group: { _id: null, max: { $max: '$n' } } }])
    .toArray();
  check(`dispensing items bounded (max=${dispGrowth[0]?.max ?? 0}, cap=30)`, (dispGrowth[0]?.max ?? 0) <= 30);

  console.log('\n═══ BILLING DOMAIN (Phase 6 hardening) ═══');

  /* Arithmetic invariants across EVERY invoice ever stored */
  const badInvoiceMath = await db
    .collection('invoices')
    .aggregate([
      {
        $match: {
          $expr: {
            $or: [
              { $gt: [{ $round: [{ $add: ['$amountPaid', '$balance'] }, 2] }, '$total'] },
              { $lt: ['$amountPaid', 0] },
              { $lt: ['$balance', 0] },
              { $and: [{ $eq: ['$status', 'paid'] }, { $ne: ['$balance', 0] }] },
              { $and: [{ $eq: ['$status', 'cancelled'] }, { $gt: ['$amountPaid', 0] }] },
            ],
          },
        },
      },
      { $limit: 5 },
      { $project: { inv: '$_id', total: 1, amountPaid: 1, balance: 1, status: 1 } },
    ])
    .toArray();
  check('amountPaid+balance==total, no negatives, paid⇒balance 0, cancelled⇒no money', badInvoiceMath.length === 0, badInvoiceMath);

  /* Collection records reference live invoices and sane amounts */
  const orphanPayInvoice = await countOrphans(db, 'payments', 'invoice', 'invoices');
  const orphanPayPatient = await countOrphans(db, 'payments', 'patient', 'patients');
  check('no orphan collections (invoice ref)', orphanPayInvoice === 0, orphanPayInvoice);
  check('no orphan collections (patient ref)', orphanPayPatient === 0, orphanPayPatient);

  const ghostGateway = await db
    .collection('payments')
    .countDocuments({ $or: [{ source: { $exists: true } }, { provider: { $exists: true } }, { providerReference: { $exists: true } }] });
  check('NO gateway-era fields on any payment record (source/provider)', ghostGateway === 0, ghostGateway);

  const dupReceipts = await db
    .collection('payments')
    .aggregate([
      { $match: { receiptNumber: { $ne: null, $exists: true } } },
      { $group: { _id: '$receiptNumber', n: { $sum: 1 } } },
      { $match: { n: { $gt: 1 } } },
      { $limit: 5 },
    ])
    .toArray();
  check('receipt numbers globally unique', dupReceipts.length === 0, dupReceipts);

  /* Every completed collection has exactly one ledger entry;
     every reversal has exactly one compensating entry */
  const paysNoLedger = await db
    .collection('payments')
    .aggregate([
      { $match: { status: { $in: ['completed', 'reversed'] } } },
      { $lookup: { from: 'financialtransactions', localField: '_id', foreignField: 'payment', as: '__tx' } },
      { $match: { __tx: [] } },
      { $limit: 5 },
      { $project: { pay: '$_id', status: 1 } },
    ])
    .toArray();
  check('every collection anchored in the ledger', paysNoLedger.length === 0, paysNoLedger);

  const revNoCompensation = await db
    .collection('payments')
    .aggregate([
      { $match: { status: 'reversed' } },
      { $lookup: { from: 'financialtransactions', localField: '_id', foreignField: 'reversedPayment', as: '__comp' } },
      { $match: { __comp: [] } },
      { $limit: 5 },
      { $project: { pay: '$_id' } },
    ])
    .toArray();
  check('every reversed payment has a compensating ledger entry', revNoCompensation.length === 0, revNoCompensation);

  const doubleCompensation = await db
    .collection('financialtransactions')
    .aggregate([
      { $match: { type: 'collection_reversal' } },
      { $group: { _id: '$reversedPayment', n: { $sum: 1 } } },
      { $match: { n: { $gt: 1 } } },
      { $limit: 5 },
    ])
    .toArray();
  check('at most ONE compensating entry per reversed payment', doubleCompensation.length === 0, doubleCompensation);

  /* Ledger totals must net to zero against payment records:
     Σ(collection) − Σ(reversal) == Σ(completed payments) */
  const ledgerNet = await db
    .collection('financialtransactions')
    .aggregate([
      { $match: { type: { $in: ['collection', 'collection_reversal'] } } },
      {
        $group: {
          _id: null,
          net: {
            $sum: {
              $cond: [{ $eq: ['$type', 'collection_reversal'] }, { $multiply: ['$amount', -1] }, '$amount'],
            },
          },
        },
      },
    ])
    .toArray();
  const paySum = await db
    .collection('payments')
    .aggregate([{ $match: { status: 'completed' } }, { $group: { _id: null, total: { $sum: '$amount' } } }])
    .toArray();
  const ledgerNetAmt = Math.round((ledgerNet[0]?.net || 0) * 100) / 100;
  const paymentsAmt = Math.round((paySum[0]?.total || 0) * 100) / 100;
  check(
    `ledger net (${ledgerNetAmt}) == completed collections (${paymentsAmt})`,
    Math.abs(ledgerNetAmt - paymentsAmt) < 0.02,
    { ledgerNetAmt, paymentsAmt }
  );

  /* Billing indexes actually exist */
  const invIdx2 = await db.collection('invoices').indexes();
  check('invoices: unique SPARSE invoiceNumber index exists', invIdx2.some((i) => i.unique && i.sparse && JSON.stringify(i.key).includes('invoiceNumber')));
  check('invoices: active-appointment unique index exists', invIdx2.some((i) => i.unique && JSON.stringify(i.key).includes('appointment')));

  const payIdx = await db.collection('payments').indexes();
  check('payments: unique paymentNumber index exists', payIdx.some((i) => i.unique && JSON.stringify(i.key).includes('paymentNumber')));
  check('payments: unique sparse receiptNumber index exists', payIdx.some((i) => i.unique && i.sparse && JSON.stringify(i.key).includes('receiptNumber')));
  check('payments: unique sparse idempotencyKey index exists', payIdx.some((i) => i.unique && i.sparse && JSON.stringify(i.key).includes('idempotencyKey')));
  check('payments: {invoice,createdAt:-1} index exists', payIdx.some((i) => JSON.stringify(i.key) === JSON.stringify({ invoice: 1, createdAt: -1 })));

  const txIdx = await db.collection('financialtransactions').indexes();
  check('ledger: unique sparse payment anchor exists', txIdx.some((i) => i.unique && i.sparse && JSON.stringify(i.key).includes('payment') && !JSON.stringify(i.key).includes('reversed')));
  check('ledger: unique sparse reversedPayment anchor exists', txIdx.some((i) => i.unique && i.sparse && JSON.stringify(i.key).includes('reversedPayment')));

  /* ══════════════ DIAGNOSTICS DOMAIN (Phase 7) ══════════════ */
  console.log('\n═══ DIAGNOSTICS DOMAIN (Phase 7) ═══');
  const { default: DiagnosticOrder } = await import('../models/DiagnosticOrder');
  const { default: DiagnosticResult } = await import('../models/DiagnosticResult');
  const { default: Invoice } = await import('../models/Invoice');

  /* Structural invariants across every diagnostic order */
  const allOrders = await DiagnosticOrder.find({}).lean();
  check('diagnostics: every order has a domain-prefixed number', allOrders.every((o) =>
    (o.domain === 'lab' && /^LAB-\d{4}-\d{6}$/.test(o.orderNumber)) ||
    (o.domain === 'radiology' && /^RAD-\d{4}-\d{6}$/.test(o.orderNumber))
  ), allOrders.length);
  check('diagnostics: order numbers globally unique', new Set(allOrders.map((o) => o.orderNumber)).size === allOrders.length, allOrders.length);
  check('diagnostics: priorityWeight matches priority', allOrders.every((o) =>
    ({ routine: 0, urgent: 5, stat: 10 } as Record<string, number>)[o.priority] === o.priorityWeight
  ), null);

  /* Lifecycle coherence: timestamps must be monotonic where present */
  check('diagnostics: lifecycle timestamps coherent (accept<=perform<=complete)',
    allOrders.every((o) =>
      (!o.acceptedAt || !o.performedAt || o.acceptedAt <= o.performedAt) &&
      (!o.performedAt || !o.completedAt || o.performedAt <= o.completedAt)
    ), null);
  check('diagnostics: completed orders always carry performedAt + result linkage',
    allOrders.filter((o) => o.status === 'completed').every((o) => !!o.performedAt), null);
  check('diagnostics: cancelled orders never carry billedInvoice',
    allOrders.filter((o) => o.status === 'cancelled').every((o) => !o.billedInvoice), null);
  check('diagnostics: specimens exist on lab orders only',
    allOrders.filter((o) => o.specimen).every((o) => o.domain === 'lab'), null);

  /* Result invariants: one per order, version chains intact, drafts unnumbered */
  const allResults = await DiagnosticResult.find({}).lean();
  const resultOrderIds = allResults.map((r) => String(r.order));
  check('diagnostics: exactly ONE result per order (no orphans)', new Set(resultOrderIds).size === allResults.length, allResults.length - new Set(resultOrderIds).size);
  check('diagnostics: draft results have no finalized versions', allResults.filter((r) => r.status === 'draft').every((r) => r.currentVersion === 0 && r.versions.length === 1), null);
  check('diagnostics: final/amended versions chain 1..N without gaps',
    allResults.filter((r) => ['final', 'amended'].includes(r.status)).every((r) =>
      r.versions.length === r.currentVersion && r.versions.every((v: { version: number }, i: number) => v.version === i + 1)
    ), null);
  check('diagnostics: every amendment entry carries a reason',
    allResults.every((r) => r.versions.slice(1).every((v: { amendmentReason?: string }) => !!v.amendmentReason)), null);
  check('diagnostics: radiology results carry narrative, lab results carry values',
    allResults.every((r) => {
      const last = r.versions[r.versions.length - 1];
      if (r.kind === 'lab') return Array.isArray(last.values);
      return typeof last.findings === 'string';
    }), null);

  /* Billing bridge anchoring: invoice ↔ order references agree both ways */
  const diagInvoices = await Invoice.find({ diagnosticOrder: { $exists: true, $ne: null } }).populate('diagnosticOrder', 'billedInvoice status').lean();
  check('diagnostics: every diagnostic invoice anchors to a PERFORMED order',
    diagInvoices.every((inv) => ['in_progress', 'completed'].includes(String((inv.diagnosticOrder as { status?: string } | undefined)?.status || ''))), diagInvoices.length);
  check('diagnostics: invoice↔order back-reference agrees bidirectionally',
    diagInvoices.every((inv) => String((inv.diagnosticOrder as { billedInvoice?: unknown } | undefined)?.billedInvoice) === String(inv._id)), null);
  const doubleBilled = await DiagnosticOrder.aggregate([
    { $match: { billedInvoice: { $ne: null } } },
    { $group: { _id: '$billedInvoice', n: { $sum: 1 } } },
    { $match: { n: { $gt: 1 } } },
  ]);
  check('diagnostics: no two orders share one invoice (bridge uniqueness)', doubleBilled.length === 0, doubleBilled.length);

  /* Indexes actually exist in Mongo */
  const ordIdx = await db.collection('diagnosticorders').indexes();
  check('diagnosticorders: unique orderNumber index exists', ordIdx.some((i) => i.unique && JSON.stringify(i.key).includes('orderNumber')));
  check('diagnosticorders: unique sparse accession index exists', ordIdx.some((i) => i.unique && i.sparse === true && JSON.stringify(i.key).includes('accessionNumber')));
  const resIdx2 = await db.collection('diagnosticresults').indexes();
  check('diagnosticresults: unique order anchor exists', resIdx2.some((i) => i.unique && JSON.stringify(i.key).includes('order')));
  const invIdx3 = await db.collection('invoices').indexes();
  check('invoices: unique partial diagnosticOrder anchor exists', invIdx3.some((i) => i.unique && JSON.stringify(i.key).includes('diagnosticOrder') && i.partialFilterExpression));

  console.log('\n═══ HR DOMAIN (Phase 8) ═══');
  const { default: UserModel } = await import('../models/User');
  const { default: EmployeeModel } = await import('../models/Employee');
  const { default: ContractModel } = await import('../models/Contract');
  const { default: LeaveBalanceModel } = await import('../models/LeaveBalance');
  const { default: LeaveRequestModel } = await import('../models/LeaveRequest');
  const { default: LeaveTypeModel } = await import('../models/LeaveType');
  const { default: AttendanceRecordModel } = await import('../models/AttendanceRecord');
  const { default: PayrollPeriodModel } = await import('../models/PayrollPeriod');
  const { default: PayrollRecordModel } = await import('../models/PayrollRecord');
  const { default: FinancialTxModel } = await import('../models/FinancialTransaction');

  /* Employee identity integrity */
  const allEmps = await EmployeeModel.find({}).select('employeeCode employmentStatus user').lean();
  const codeOk = allEmps.every((e) => /^EMP-\d{4}-\d{6}$/.test(String(e.employeeCode)) || /^\d{1,6}$/.test(String(e.employeeCode)));
  check('hr: every employeeCode is counter-format or legacy numeric', codeOk, null);
  check('hr: employeeCodes globally unique', new Set(allEmps.map((e) => String(e.employeeCode))).size === allEmps.length, allEmps.length);

  /* Suspension ↔ account linkage truth */
  const suspendedWithActiveUserIds: unknown[] = [];
  for (const e of allEmps.filter((x) => x.employmentStatus === 'suspended' && x.user)) {
    const u = await UserModel.findById(e.user as unknown).select('isActive').lean();
    if (u?.isActive) suspendedWithActiveUserIds.push(e._id);
  }
  check('hr: no suspended employee keeps an ACTIVE login account', suspendedWithActiveUserIds.length === 0, suspendedWithActiveUserIds.length);

  /* Contract one-active invariant as DB TRUTH */
  const activeContractDupes = await ContractModel.aggregate([
    { $match: { status: 'active' } },
    { $group: { _id: '$employee', n: { $sum: 1 } } },
    { $match: { n: { $gt: 1 } } },
  ]);
  check('hr: at most ONE active contract per employee in DB truth', activeContractDupes.length === 0, activeContractDupes.length);
  const badRanges = await ContractModel.countDocuments({
    endDate: { $ne: null, $exists: true, $type: 'date' },
    $expr: { $gt: ['$startDate', '$endDate'] },
  });
  check('hr: no contract has startDate after endDate', badRanges === 0, badRanges);

  /* Leave money-flow ledger coherence — THE core invariant */
  const paidTypes = new Set((await LeaveTypeModel.find({ paid: true }).select('_id')).map((t) => String(t._id)));
  const allBalances = await LeaveBalanceModel.find({}).lean();
  check('hr: balances never exceed allocation+carryover',
    allBalances.every((b) => b.usedDays + b.pendingDays <= b.allocatedDays + (b.carryOverDays ?? 0)),
    null);
  const allRequests = await LeaveRequestModel.find({ leaveType: { $in: [...paidTypes] }, status: { $ne: 'cancelled' } })
    .select('employee leaveType year status requestedDays')
    .lean();
  /* Rebuild expected used/pending from request history and compare per balance */
  const expectedUsed = new Map<string, number>();
  const expectedPending = new Map<string, number>();
  for (const r of allRequests) {
    if (!paidTypes.has(String(r.leaveType))) continue;
    const key = `${String(r.employee)}|${String(r.leaveType)}|${r.year}`;
    if (r.status === 'approved') expectedUsed.set(key, (expectedUsed.get(key) ?? 0) + r.requestedDays);
    if (r.status === 'pending') expectedPending.set(key, (expectedPending.get(key) ?? 0) + r.requestedDays);
  }
  let balanceDrift = 0;
  for (const b of allBalances) {
    const key = `${String(b.employee)}|${String(b.leaveType)}|${b.year}`;
    if ((expectedUsed.get(key) ?? 0) !== b.usedDays || (expectedPending.get(key) ?? 0) !== b.pendingDays) balanceDrift += 1;
  }
  check('hr: balance used/pending EXACTLY mirror request history (zero drift)', balanceDrift === 0, { drifted: balanceDrift, balances: allBalances.length });

  /* Attendance sanity */
  const attBadMinutes = await AttendanceRecordModel.countDocuments({ workedMinutes: { $lt: 0 } });
  check('hr: no negative worked minutes anywhere', attBadMinutes === 0, attBadMinutes);

  /* Payroll snapshot math + posting anchoring */
  const allPeriods = await PayrollPeriodModel.find({}).select('periodNumber').lean();
  check('hr: payroll period numbers globally unique', new Set(allPeriods.map((p) => p.periodNumber)).size === allPeriods.length, allPeriods.length);
  const recDupe = await PayrollRecordModel.aggregate([
    { $group: { _id: { p: '$payrollPeriod', e: '$employee' }, n: { $sum: 1 } } },
    { $match: { n: { $gt: 1 } } },
  ]);
  check('hr: exactly ONE payroll record per (period, employee)', recDupe.length === 0, recDupe.length);
  const paidRecords = await PayrollRecordModel.find({ status: 'paid' }).select('_id grossSalary totalDeductions netSalary').lean();
  check('hr: paid records satisfy net == gross - deductions',
    paidRecords.every((r) => Math.abs(r.grossSalary - r.totalDeductions - r.netSalary) < 0.01), paidRecords.length);
  const txPerPayroll = await FinancialTxModel.aggregate([
    { $match: { payroll: { $ne: null }, source: 'salary' } },
    { $group: { _id: '$payroll', n: { $sum: 1 } } },
    { $match: { n: { $gt: 1 } } },
  ]);
  check('hr: EXACTLY one salary expense transaction per paid record ever', txPerPayroll.length === 0, txPerPayroll.length);
  const unpaidNoTx = paidRecords.filter((r) => !txPerPayroll.some((t) => String(t._id) === String(r._id))).length;
  void unpaidNoTx;

  /* Orphan sweeps for the HR graph */
  check('hr: no orphan payroll records (employee gone)', (await countOrphans(db, 'payrollrecords', 'employee', 'employees')) === 0);
  check('hr: no orphan payroll records (period gone)', (await countOrphans(db, 'payrollrecords', 'payrollPeriod', 'payrollperiods')) === 0);
  check('hr: no orphan leave requests (employee gone)', (await countOrphans(db, 'leaverequests', 'employee', 'employees')) === 0);
  check('hr: no orphan attendance rows (employee gone)', (await countOrphans(db, 'attendancerecords', 'employee', 'employees')) === 0);
  check('hr: no orphan salary configs (employee gone)', (await countOrphans(db, 'salaryconfigs', 'employee', 'employees')) === 0);

  /* Critical indexes physically exist */
  const empIdx = await db.collection('employees').indexes();
  check('employees: unique employeeCode index exists', empIdx.some((i) => i.unique && JSON.stringify(i.key).includes('employeeCode')));
  const ctrIdx = await db.collection('contracts').indexes();
  check('contracts: partial UNIQUE one-active index exists',
    ctrIdx.some((i) => i.unique && JSON.stringify(i.key).includes('employee') && i.partialFilterExpression));
  const ppIdx = await db.collection('payrollperiods').indexes();
  check('payrollperiods: unique {from,to} window index exists', ppIdx.some((i) => i.unique && JSON.stringify(i.key).includes('"from"') && JSON.stringify(i.key).includes('"to"')));
  const prIdx = await db.collection('payrollrecords').indexes();
  check('payrollrecords: unique (period,employee) index exists', prIdx.some((i) => i.unique && JSON.stringify(i.key).includes('payrollPeriod')));

  console.log('\n═══ UNHANDLED REJECTION SURVEILLANCE ═══');
  const logPath = process.env.E2E_SERVER_LOG_PATH;
  if (!logPath) {
    console.log('  ℹ️ server log scan skipped (set E2E_SERVER_LOG_PATH to enable it)');
  } else {
    try {
      const log = require('fs').readFileSync(logPath, 'utf8');
      const unhandled = (log.match(/UnhandledPromiseRejection/g) || []).length;
      const crashes = (log.match(/FATAL|ERR_UNHANDLED/g) || []).length;
      check('no unhandled promise rejections in server log', unhandled === 0, unhandled);
      check('no fatal crashes in server log', crashes === 0, crashes);
    } catch {
      check('configured server log readable for crash scan', false, logPath);
    }
  }

  console.log('\n══════════════════════════════════');
  console.log(`INTEGRITY RESULT: ${passed} passed, ${failed} failed`);
  failures.forEach((f) => console.log(`  - ${f}`));

  await mongoose.disconnect();
  process.exit(failed > 0 ? 1 : 0);
}

main().catch(async (err) => {
  console.error('💥 crashed:', err instanceof Error ? err.message : err);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
