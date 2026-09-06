import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import User from '../../models/User';
import Patient from '../../models/Patient';
import Doctor from '../../models/Doctor';
import Service from '../../models/Service';
import DiagnosticOrder from '../../models/DiagnosticOrder';
import DiagnosticResult from '../../models/DiagnosticResult';
import Invoice, { IInvoiceDocument } from '../../models/Invoice';
import Payment from '../../models/Payment';
import FinancialTransaction from '../../models/FinancialTransaction';

/* Unit battery for the diagnostics lifecycle (Phase 7).
   Runs against a scratch database like financial.test.ts. */

const DB_NAME = 'dz-diagnostics-test';
const MONGO_URI = `mongodb://localhost:27017/${DB_NAME}`;

const admin = { id: '', role: 'hospital_admin' };
const labTech = { id: '', role: 'lab_technician' };
const radTech = { id: '', role: 'radiology_technician' };
let doctorUserId = '';
let doctorProfileId = '';

let patientId = '';
let cbcServiceId = '';
let xrayServiceId = '';
let consultationId = '';

/* Minimal AuthRequest stand-in — logAudit only reads user/ip fields and
   swallows its own errors */
const fakeReq = { user: { id: '0'.repeat(24), role: 'system', permissions: [] }, headers: {}, ip: '127.0.0.1' } as never;

async function mkLabOrder() {
  const { createOrder } = await import('../../services/diagnosticService');
  return createOrder(fakeReq, admin, {
    domain: 'lab',
    patientId,
    doctorId: doctorProfileId,
    items: [{ serviceId: String(cbcServiceId) }],
    priority: 'urgent',
  });
}

async function driveToInProgress(orderId: string) {
  const svc = await import('../../services/diagnosticService');
  await svc.acceptOrder(fakeReq, labTech, orderId);
  await svc.collectSpecimen(fakeReq, labTech, orderId, { type: 'EDTA blood' });
  return svc.startProcessing(fakeReq, labTech, orderId);
}

beforeAll(async () => {
  await mongoose.connect(MONGO_URI);
  await mongoose.connection.dropDatabase();
  await Promise.all([
    User.syncIndexes(),
    Patient.syncIndexes(),
    Doctor.syncIndexes(),
    Service.syncIndexes(),
    DiagnosticOrder.syncIndexes(),
    DiagnosticResult.syncIndexes(),
    Invoice.syncIndexes(),
    Payment.syncIndexes(),
    FinancialTransaction.syncIndexes(),
  ]);

  const uAdmin = await User.create({ name: 'أدمن', email: 'admin@d.test', password: 'Passw0rd!x', role: 'hospital_admin', isVerified: true, isActive: true });
  const uTechL = await User.create({ name: 'فني مختبر', email: 'labtech@d.test', password: 'Passw0rd!x', role: 'lab_technician', isVerified: true, isActive: true });
  const uTechR = await User.create({ name: 'فني أشعة', email: 'radtech@d.test', password: 'Passw0rd!x', role: 'radiology_technician', isVerified: true, isActive: true });
  const uDoc = await User.create({ name: 'د. تجربة', email: 'doctor@d.test', password: 'Passw0rd!x', role: 'doctor', isVerified: true, isActive: true });
  const uPat = await User.create({ name: 'مريض', email: 'patient@d.test', password: 'Passw0rd!x', role: 'patient', isVerified: true, isActive: true });

  admin.id = String(uAdmin._id);
  labTech.id = String(uTechL._id);
  radTech.id = String(uTechR._id);
  (fakeReq as { user: { id: string } }).user.id = admin.id;

  const patient = await Patient.create({
    user: uPat._id,
    mrn: 'MRN-2099-000001',
    gender: 'ذكر',
    phone: '0500000001',
  });
  patientId = String(patient._id);

  const doctor = await Doctor.create({ user: uDoc._id, consultationFee: 300 });
  doctorProfileId = String(doctor._id);
  doctorUserId = String(uDoc._id);

  const svc = async (code: string, category: string, price: number) => {
    const doc = new Service({ code, name: code, category, defaultPrice: price } as never);
    await doc.save();
    return doc;
  };
  consultationId = String((await svc('CONSULTATION', 'consultation', 350))._id);
  cbcServiceId = String((await svc('LAB_CBC', 'lab', 120))._id);
  xrayServiceId = String((await svc('XRAY_CHEST', 'imaging', 200))._id);
});

afterAll(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

describe('diagnostics lifecycle guards', () => {
  it('rejects result entry before the explicit perform step', async () => {
    const order = await mkLabOrder();
    const svc = await import('../../services/diagnosticService');
    await svc.acceptOrder(fakeReq, labTech, String(order._id));
    await expect(
      svc.submitResult(fakeReq, labTech, String(order._id), {
        values: [{ name: 'Hb', valueNumeric: 11.2, unit: 'g/dL', refLow: 12, refHigh: 16 }],
      })
    ).rejects.toMatchObject({ code: 'NOT_PERFORMED_YET' });
  });

  it('derives LOW/HIGH/CRITICAL flags server-side', async () => {
    const order = await mkLabOrder();
    await driveToInProgress(String(order._id));
    const svc = await import('../../services/diagnosticService');
    await svc.markPerformed(fakeReq, labTech, String(order._id));
    const r = await svc.submitResult(fakeReq, labTech, String(order._id), {
      values: [
        { name: 'Hb', valueNumeric: 11.2, unit: 'g/dL', refLow: 12, refHigh: 16 },
        { name: 'WBC', valueNumeric: 7.5, unit: '10^9/L', refLow: 4, refHigh: 11 },
        { name: 'Glucose', valueNumeric: 400, unit: 'mg/dL', refLow: 70, refHigh: 110, criticalHigh: 350 },
      ],
    });
    const flags = r.versions[0].values!.map((v) => v.flag);
    expect(flags).toEqual(['low', 'normal', 'critical']);
  });

  it('finalize completes the order and makes the result immutable', async () => {
    const order = await mkLabOrder();
    await driveToInProgress(String(order._id));
    const svc = await import('../../services/diagnosticService');
    await svc.markPerformed(fakeReq, labTech, String(order._id));
    await svc.submitResult(fakeReq, labTech, String(order._id), {
      values: [{ name: 'Hb', valueNumeric: 13 }],
    });
    await svc.finalizeResult(fakeReq, labTech, String(order._id));

    const o = await DiagnosticOrder.findById(order._id);
    expect(o!.status).toBe('completed');
    expect(o!.completedAt).toBeTruthy();

    /* Re-submitting content after finalization must fail */
    await expect(
      svc.submitResult(fakeReq, labTech, String(order._id), { values: [{ name: 'Hb', valueNumeric: 99 }] })
    ).rejects.toMatchObject({ code: 'RESULT_ALREADY_FINALIZED' });
  });

  it('amendment appends an immutable version with reason (never overwrites)', async () => {
    const order = await mkLabOrder();
    await driveToInProgress(String(order._id));
    const svc = await import('../../services/diagnosticService');
    await svc.markPerformed(fakeReq, labTech, String(order._id));
    await svc.submitResult(fakeReq, labTech, String(order._id), {
      values: [{ name: 'Hb', valueNumeric: 9 }],
    });
    await svc.finalizeResult(fakeReq, labTech, String(order._id));
    const amended = await svc.amendResult(fakeReq, labTech, String(order._id), 'خطأ سحب عينة', {
      values: [{ name: 'Hb', valueNumeric: 12.4 }],
    });
    expect(amended.status).toBe('amended');
    expect(amended.currentVersion).toBe(2);
    expect(amended.versions[0].values![0].valueNumeric).toBe(9); // preserved
    expect(amended.versions[1].amendmentReason).toBe('خطأ سحب عينة');
    expect(amended.versions[1].version).toBe(2);
  });

  it('cancelled orders can never be billed; performed ones cannot be cancelled', async () => {
    const svc = await import('../../services/diagnosticService');

    const pending = await mkLabOrder();
    await svc.cancelOrder(fakeReq, admin, String(pending._id), 'المريض غادر');
    await expect(svc.invoiceFromOrder(fakeReq, admin, String(pending._id))).rejects.toMatchObject({ code: 'ORDER_CANCELLED' });

    const done = await mkLabOrder();
    await driveToInProgress(String(done._id));
    await svc.markPerformed(fakeReq, labTech, String(done._id));
    await expect(svc.cancelOrder(fakeReq, admin, String(done._id), 'محاولة')).rejects.toMatchObject({ code: 'ALREADY_PERFORMED' });
  });

  it('billing requires performance and reuses ONE invoice per order (idempotent)', async () => {
    const svc = await import('../../services/diagnosticService');

    const notPerformed = await mkLabOrder();
    await svc.acceptOrder(fakeReq, labTech, String(notPerformed._id));
    await expect(svc.invoiceFromOrder(fakeReq, admin, String(notPerformed._id))).rejects.toMatchObject({ code: 'NOT_PERFORMED_YET' });

    const order = await mkLabOrder();
    await driveToInProgress(String(order._id));
    await svc.markPerformed(fakeReq, labTech, String(order._id));

    const first = await svc.invoiceFromOrder(fakeReq, admin, String(order._id));
    expect(first.existed).toBe(false);
    expect(/^INV-\d{4}-\d{6}$/.test(first.invoice.invoiceNumber || '')).toBe(true);
    /* Price resolved server-side from the catalog */
    expect(first.invoice.total).toBe(120);

    const second = await svc.invoiceFromOrder(fakeReq, admin, String(order._id));
    expect(second.existed).toBe(true);
    expect(String(second.invoice._id)).toBe(String(first.invoice._id));

    const count = await Invoice.countDocuments({ diagnosticOrder: String(order._id) });
    expect(count).toBe(1);
    const refreshed = await DiagnosticOrder.findById(order._id);
    expect(String(refreshed!.billedInvoice)).toBe(String(first.invoice._id));
  });

  it('domain scoping: technicians cannot touch the other department', async () => {
    const svc = await import('../../services/diagnosticService');
    const radOrder = await createRadOrder();
    await expect(svc.acceptOrder(fakeReq, labTech, String(radOrder._id))).rejects.toMatchObject({ code: 'DOMAIN_SCOPE_VIOLATION' });
    await expect(svc.acceptOrder(fakeReq, radTech, String((await mkLabOrder())._id))).rejects.toMatchObject({ code: 'DOMAIN_SCOPE_VIOLATION' });
    void consultationId;
  });

  it('concurrent finalize: exactly one winner, loser gets deterministic conflict', async () => {
    const order = await mkLabOrder();
    await driveToInProgress(String(order._id));
    const svc = await import('../../services/diagnosticService');
    await svc.markPerformed(fakeReq, labTech, String(order._id));
    await svc.submitResult(fakeReq, labTech, String(order._id), { values: [{ name: 'Hb', valueNumeric: 12 }] });

    const results = await Promise.allSettled([
      svc.finalizeResult(fakeReq, labTech, String(order._id)),
      svc.finalizeResult(fakeReq, admin, String(order._id)),
    ]);
    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');
    expect(fulfilled.length).toBe(1);
    expect(rejected.length).toBe(1);
    expect((rejected[0] as PromiseRejectedResult).reason).toMatchObject({ code: 'ORDER_STATE_CONFLICT' });
    expect((await DiagnosticResult.findOne({ order: order._id }))!.status).toBe('final');
  });

  it('concurrent amendments: version claim allows exactly one increment', async () => {
    const order = await mkLabOrder();
    await driveToInProgress(String(order._id));
    const svc = await import('../../services/diagnosticService');
    await svc.markPerformed(fakeReq, labTech, String(order._id));
    await svc.submitResult(fakeReq, labTech, String(order._id), { values: [{ name: 'Hb', valueNumeric: 12 }] });
    await svc.finalizeResult(fakeReq, labTech, String(order._id));

    const results = await Promise.allSettled([
      svc.amendResult(fakeReq, labTech, String(order._id), 'سبب أ', {}),
      svc.amendResult(fakeReq, labTech, String(order._id), 'سبب ب', {}),
    ]);
    const wins = results.filter((r) => r.status === 'fulfilled');
    expect(wins.length).toBe(1);
    expect((await DiagnosticResult.findOne({ order: order._id }))!.currentVersion).toBe(2);
    expect((await DiagnosticResult.findOne({ order: order._id }))!.versions.length).toBe(2);
  });

  it('specimen registration is idempotent for identical retries', async () => {
    const order = await mkLabOrder();
    const svc = await import('../../services/diagnosticService');
    await svc.acceptOrder(fakeReq, labTech, String(order._id));
    const a = await svc.collectSpecimen(fakeReq, labTech, String(order._id), { type: 'Serum' });
    const b = await svc.collectSpecimen(fakeReq, labTech, String(order._id), { type: 'Serum', accessionNumber: a.specimen!.accessionNumber });
    expect(String(b.specimen!.accessionNumber)).toBe(a.specimen!.accessionNumber);
    await expect(
      svc.collectSpecimen(fakeReq, labTech, String(order._id), { type: 'Urine', accessionNumber: 'ACC-OTHER-01' })
    ).rejects.toMatchObject({ code: 'SPECIMEN_CONFLICT' });
  });

  it('doctor review adds separate notes without touching technician content', async () => {
    const order = await mkLabOrder();
    await driveToInProgress(String(order._id));
    const svc = await import('../../services/diagnosticService');
    await svc.markPerformed(fakeReq, labTech, String(order._id));
    await svc.submitResult(fakeReq, labTech, String(order._id), { values: [{ name: 'Hb', valueNumeric: 8, refLow: 12 }] });
    await svc.finalizeResult(fakeReq, labTech, String(order._id));
    const reviewed = await svc.reviewResult(fakeReq, { id: doctorUserId, role: 'doctor' }, String(order._id), 'أنيميا — يحتاج متابعة');
    expect(reviewed.doctorNotes).toContain('متابعة');
    expect(reviewed.versions[0].enteredBy.toString()).not.toBe(admin.id);
  });
});

async function createRadOrder() {
  const { createOrder } = await import('../../services/diagnosticService');
  return createOrder(fakeReq, admin, {
    domain: 'radiology',
    patientId,
    doctorId: doctorProfileId,
    items: [{ serviceId: xrayServiceId, bodyPart: 'صدر' }],
  });
}

describe('radiology narrative workflow', () => {
  it('accept → perform → report draft → finalize keeps findings/impression', async () => {
    const svc = await import('../../services/diagnosticService');
    const order = await createRadOrder();
    await svc.acceptOrder(fakeReq, radTech, String(order._id));
    await svc.markPerformed(fakeReq, radTech, String(order._id));
    const r = await svc.submitResult(fakeReq, radTech, String(order._id), {
      findings: 'ظل في الفص السفلي الأيمن',
      impression: 'التهاب رئوي محتمل',
    });
    expect(r.status).toBe('draft');
    const fin = await svc.finalizeResult(fakeReq, radTech, String(order._id));
    expect(fin.status).toBe('final');
    expect(fin.versions[0].findings).toContain('الفص السفلي');
  });
});
