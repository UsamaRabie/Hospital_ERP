import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

import User from '../../models/User';
import Doctor from '../../models/Doctor';
import Patient from '../../models/Patient';
import Appointment from '../../models/Appointment';
import Service from '../../models/Service';
import Visit from '../../models/Visit';
import Invoice from '../../models/Invoice';
import FinancialTransaction from '../../models/FinancialTransaction';

import {
  addPerformedService,
  removePerformedService,
  completeVisit,
  postCompletionRevenue,
} from '../visitService';
import { createInvoiceFromVisit } from '../invoiceService';

/* DB-backed unit tests against a SCRATCH local database.
   Never touches doctors-zone itself. */
const TEST_URI = 'mongodb://localhost:27017/dz-clinical-test';

let doctorUserId = '';
let doctorId = '';
let otherDoctorId = '';
let patientId = '';
let consultationServiceId = '';
let labServiceId = '';

async function mkUser(role: string, email: string, extra: Record<string, unknown> = {}) {
  return User.create({
    name: `د. ${role} تجربة`,
    email,
    password: await bcrypt.hash('123456', 10),
    role,
    ...extra,
  });
}

beforeAll(async () => {
  await mongoose.connect(TEST_URI);
  await mongoose.connection.dropDatabase();
  await Promise.all([Invoice.syncIndexes(), Visit.syncIndexes()]);

  const docUser = await mkUser('doctor', 'clinical-doctor@test.local');
  doctorUserId = String(docUser._id);
  const doctorDoc = await Doctor.create({ user: doctorUserId });
  doctorId = String(doctorDoc._id);

  const otherDocUser = await mkUser('doctor', 'other-doctor@test.local');
  const otherDoctorDoc = await Doctor.create({ user: String(otherDocUser._id) });
  otherDoctorId = String(otherDoctorDoc._id);

  const pUser = await mkUser('patient', 'clinical-patient@test.local');
  const patient = await Patient.create({ user: String(pUser._id), gender: 'ذكر' });
  patientId = String(patient._id);

  const consultation = await Service.create({
    code: 'CONSULTATION',
    name: 'استشارة',
    category: 'consultation',
    defaultPrice: 350,
    createdBy: doctorUserId,
    updatedBy: doctorUserId,
  });
  consultationServiceId = String(consultation._id);
  const lab = await Service.create({
    code: 'LAB_CBC',
    name: 'صورة دم كاملة',
    category: 'lab',
    defaultPrice: 120,
    createdBy: doctorUserId,
    updatedBy: doctorUserId,
  });
  labServiceId = String(lab._id);
});

afterAll(async () => {
  await mongoose.disconnect();
});

async function mkVisit(overrides: Record<string, unknown> = {}) {
  const v = await Visit.create({
    patient: patientId,
    doctor: doctorId,
    createdBy: doctorUserId,
    chiefComplaint: 'صداع',
    ...overrides,
  });
  return v;
}

describe('addPerformedService', () => {
  it('adds an active service with identity snapshots (never price)', async () => {
    const visit = await mkVisit();
    const updated = await addPerformedService(String(visit._id), doctorUserId, {
      serviceId: consultationServiceId,
    });
    expect(updated.performedServices).toHaveLength(1);
    const line = updated.performedServices[0];
    expect(line.serviceCode).toBe('CONSULTATION');
    expect(line.serviceName).toBe('استشارة');
    expect(line.quantity).toBe(1);
    expect(String(line.performedBy)).toBe(doctorId);

    /* Clinical/financial separation: no money fields can even exist here */
    const raw = JSON.parse(JSON.stringify(line));
    expect(raw.defaultPrice).toBeUndefined();
    expect(raw.price).toBeUndefined();
    expect(raw.total).toBeUndefined();
  });

  it('merges repeated adds of the same service into one line', async () => {
    const visit = await mkVisit();
    await addPerformedService(String(visit._id), doctorUserId, { serviceId: labServiceId, quantity: 2 });
    const updated = await addPerformedService(String(visit._id), doctorUserId, { serviceId: labServiceId, quantity: 3 });
    expect(updated.performedServices).toHaveLength(1);
    expect(updated.performedServices[0].quantity).toBe(5);
  });

  it('clamps merged quantity to the maximum', async () => {
    const visit = await mkVisit();
    await addPerformedService(String(visit._id), doctorUserId, { serviceId: labServiceId, quantity: 20 });
    const updated = await addPerformedService(String(visit._id), doctorUserId, { serviceId: labServiceId, quantity: 7 });
    expect(updated.performedServices[0].quantity).toBe(20);
  });

  it('rejects out-of-range quantities with 400', async () => {
    const visit = await mkVisit();
    await expect(
      addPerformedService(String(visit._id), doctorUserId, { serviceId: labServiceId, quantity: 0 })
    ).rejects.toMatchObject({ statusCode: 400 });
    await expect(
      addPerformedService(String(visit._id), doctorUserId, { serviceId: labServiceId, quantity: 25 })
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it('rejects inactive services with 409', async () => {
    const inactive = await Service.create({
      code: 'XRAY_OLD',
      name: 'أشعة قديمة',
      category: 'imaging',
      defaultPrice: 100,
      active: false,
      createdBy: doctorUserId,
      updatedBy: doctorUserId,
    });
    const visit = await mkVisit();
    await expect(
      addPerformedService(String(visit._id), doctorUserId, { serviceId: String(inactive._id) })
    ).rejects.toMatchObject({ statusCode: 409, code: 'SERVICE_INACTIVE' });
  });

  it('rejects unknown services with 404', async () => {
    const visit = await mkVisit();
    await expect(
      addPerformedService(String(visit._id), doctorUserId, { serviceId: new mongoose.Types.ObjectId().toString() })
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  it('forbids another doctor from touching a visit they do not own', async () => {
    const visit = await mkVisit();
    const otherUser = await User.findOne({ email: 'other-doctor@test.local' });
    await expect(
      addPerformedService(String(visit._id), String(otherUser!._id), { serviceId: labServiceId })
    ).rejects.toMatchObject({ statusCode: 403 });
  });
});

describe('removePerformedService', () => {
  it('removes an existing line and 404s unknown ids', async () => {
    const visit = await mkVisit();
    const withLine = await addPerformedService(String(visit._id), doctorUserId, { serviceId: labServiceId });
    const itemId = String(withLine.performedServices[0]._id);
    const afterRemove = await removePerformedService(String(visit._id), doctorUserId, itemId);
    expect(afterRemove.performedServices).toHaveLength(0);

    await expect(removePerformedService(String(visit._id), doctorUserId, itemId)).rejects.toMatchObject({
      statusCode: 404,
    });
  });
});

describe('completeVisit', () => {
  it('blocks completion without documentation', async () => {
    const visit = await mkVisit(); // no diagnosis, no notes
    await expect(completeVisit(String(visit._id), doctorUserId)).rejects.toMatchObject({ statusCode: 409 });
  });

  it('completes with clinical notes only and stamps audit fields; free follow-ups legal', async () => {
    const visit = await mkVisit({ clinicalNotes: 'متابعة دورية بدون خدمات' });
    const done = await completeVisit(String(visit._id), doctorUserId);
    expect(done.status).toBe('completed');
    expect(done.completedAt).toBeTruthy();
    expect(String(done.completedBy)).toBe(doctorUserId);
    expect(done.performedServices).toHaveLength(0);
  });

  it('is idempotent-guarded: completing twice 409s', async () => {
    const visit = await mkVisit({ diagnosis: 'التهاب حلق' });
    await completeVisit(String(visit._id), doctorUserId);
    await expect(completeVisit(String(visit._id), doctorUserId)).rejects.toMatchObject({
      statusCode: 409,
      code: 'VISIT_ALREADY_COMPLETED',
    });
  });

  it('locks the encounter after completion (services & edits immutable)', async () => {
    const visit = await mkVisit({ diagnosis: 'تشخيص' });
    await completeVisit(String(visit._id), doctorUserId);
    await expect(
      addPerformedService(String(visit._id), doctorUserId, { serviceId: labServiceId })
    ).rejects.toMatchObject({ statusCode: 409, code: 'VISIT_COMPLETED_IMMUTABLE' });
  });

  it('finalizes the linked appointment and accrues revenue exactly once', async () => {
    const appt = await Appointment.create({
      patient: patientId,
      doctor: doctorId,
      date: new Date(),
      startTime: '10:00',
      endTime: '10:30',
      status: 'in_consultation',
      amount: 350,
    });
    const visit = await mkVisit({ appointment: String(appt._id), diagnosis: 'أنيميا' });
    await completeVisit(String(visit._id), doctorUserId);

    const refreshedAppt = await Appointment.findById(appt._id);
    expect(refreshedAppt!.status).toBe('completed');

    const txs = await FinancialTransaction.find({ appointment: appt._id, type: 'revenue' });
    expect(txs).toHaveLength(1);
    expect(txs[0].amount).toBe(350);
    expect(txs[0].source).toBe('appointment');
  });

  it('postCompletionRevenue does not duplicate on repeat calls', async () => {
    const appt = await Appointment.create({
      patient: patientId,
      doctor: doctorId,
      date: new Date(),
      startTime: '11:00',
      endTime: '11:30',
      status: 'completed',
      amount: 200,
    });
    await postCompletionRevenue(appt);
    await postCompletionRevenue(appt);
    const txs = await FinancialTransaction.find({ appointment: appt._id, type: 'revenue' });
    expect(txs).toHaveLength(1);
  });
});

describe('createInvoiceFromVisit', () => {
  it('refuses to bill an unfinished encounter', async () => {
    const visit = await mkVisit();
    await addPerformedService(String(visit._id), doctorUserId, { serviceId: consultationServiceId });
    await expect(createInvoiceFromVisit(String(visit._id), doctorUserId)).rejects.toMatchObject({
      statusCode: 409,
    });
  });

  it('bills completed visits at CURRENT catalog prices with snapshots; idempotent', async () => {
    /* Price the catalog NOW, then change it afterwards — invoice must carry
       the price at billing time, computed server-side */
    const svc = await Service.findById(labServiceId);
    svc!.defaultPrice = 150;
    await svc!.save();

    const visit = await mkVisit({ diagnosis: 'فقر دم' });
    await addPerformedService(String(visit._id), doctorUserId, { serviceId: labServiceId, quantity: 2 });
    await completeVisit(String(visit._id), doctorUserId);

    const first = await createInvoiceFromVisit(String(visit._id), doctorUserId);
    expect(first.existed).toBe(false);
    expect(first.invoice.total).toBe(300); // 2 × 150 current price
    expect(first.invoice.items[0].serviceCode).toBe('LAB_CBC');
    expect(first.invoice.invoiceNumber).toMatch(/^INV-\d{4}-\d{6}$/);
    expect(first.invoice.visit?.toString()).toBe(String(visit._id));
    expect(first.invoice.status).toBe('issued'); // numbered immediately

    /* Catalog price moves AFTER billing — invoice untouched */
    svc!.defaultPrice = 999;
    await svc!.save();

    const second = await createInvoiceFromVisit(String(visit._id), doctorUserId);
    expect(second.existed).toBe(true);
    expect(String(second.invoice._id)).toBe(String(first.invoice._id));
    expect(second.invoice.total).toBe(300);
  });

  it('skips deleted catalog services with warnings, bills the rest', async () => {
    const ghost = await Service.create({
      code: 'GHOST_SVC',
      name: 'خدمة ستُحذف',
      category: 'procedure',
      defaultPrice: 80,
      createdBy: doctorUserId,
      updatedBy: doctorUserId,
    });
    const visit = await mkVisit({ diagnosis: 'جرحة' });
    await addPerformedService(String(visit._id), doctorUserId, { serviceId: String(ghost._id) });
    await addPerformedService(String(visit._id), doctorUserId, { serviceId: consultationServiceId });
    await ghost.deleteOne();
    await completeVisit(String(visit._id), doctorUserId);

    const result = await createInvoiceFromVisit(String(visit._id), doctorUserId);
    expect(result.warnings.some((w) => w.includes('GHOST') || w.includes('محذوفة'))).toBe(true);
    expect(result.invoice.items).toHaveLength(1); // consultation only
    expect(result.invoice.total).toBe(350);
  });

  it('conflicts 409 when the appointment already carries an active invoice', async () => {
    const appt = await Appointment.create({
      patient: patientId,
      doctor: doctorId,
      date: new Date(),
      startTime: '12:00',
      endTime: '12:30',
      status: 'in_consultation',
      amount: 350,
    });
    /* Checkout-style invoice on the appointment */
    await Invoice.create({
      invoiceNumber: 'INV-TEST-APPT-1',
      patient: patientId,
      appointment: String(appt._id),
      items: [
        {
          _id: new mongoose.Types.ObjectId(),
          service: consultationServiceId,
          serviceCode: 'CONSULTATION',
          serviceName: 'استشارة',
          quantity: 1,
          unitPrice: 350,
          discount: 0,
          tax: 0,
          total: 350,
        },
      ],
      subtotal: 350,
      discount: 0,
      tax: 0,
      total: 350,
      amountPaid: 0,
      balance: 350,
      status: 'draft',
      paymentStatus: 'unpaid',
      currency: 'EGP',
      createdBy: doctorUserId,
    });

    const visit = await mkVisit({ appointment: String(appt._id), diagnosis: 'زكام' });
    await addPerformedService(String(visit._id), doctorUserId, { serviceId: consultationServiceId });
    await completeVisit(String(visit._id), doctorUserId);

    await expect(createInvoiceFromVisit(String(visit._id), doctorUserId)).rejects.toMatchObject({
      statusCode: 409,
    });
  });

  it('refuses invoicing a visit with no performed services', async () => {
    const visit = await mkVisit({ diagnosis: 'متابعة مجانية' });
    await completeVisit(String(visit._id), doctorUserId);
    await expect(createInvoiceFromVisit(String(visit._id), doctorUserId)).rejects.toMatchObject({
      statusCode: 409,
    });
  });

  it('enforces uniqueness at the DATABASE level (race-proof)', async () => {
    const visit = await mkVisit({ diagnosis: 'كسر' });
    await addPerformedService(String(visit._id), doctorUserId, { serviceId: labServiceId });
    await completeVisit(String(visit._id), doctorUserId);
    const result = await createInvoiceFromVisit(String(visit._id), doctorUserId);

    let dupError: unknown;
    try {
      await Invoice.create({
        invoiceNumber: 'INV-TEST-DUP-1',
        patient: patientId,
        visit: String(visit._id),
        items: [
          {
            _id: new mongoose.Types.ObjectId(),
            service: labServiceId,
            serviceCode: 'LAB_CBC',
            serviceName: 'x',
            quantity: 1,
            unitPrice: 10,
            discount: 0,
            tax: 0,
            total: 10,
          },
        ],
        subtotal: 10,
        discount: 0,
        tax: 0,
        total: 10,
        amountPaid: 0,
        balance: 10,
        status: 'draft',
        paymentStatus: 'unpaid',
        currency: 'EGP',
        createdBy: doctorUserId,
      });
    } catch (e) {
      dupError = e;
    }
    expect((dupError as { code?: number })?.code).toBe(11000);
    expect(String(result.invoice.visit)).toBe(String(visit._id));
  });

  it('cancelled invoices free the visit reference for re-billing', async () => {
    const visit = await mkVisit({ diagnosis: 'حساسية' });
    await addPerformedService(String(visit._id), doctorUserId, { serviceId: labServiceId });
    await completeVisit(String(visit._id), doctorUserId);

    const first = await createInvoiceFromVisit(String(visit._id), doctorUserId);
    first.invoice.status = 'cancelled';
    first.invoice.cancelledAt = new Date();
    first.invoice.cancelReason = 'خطأ إداري';
    await first.invoice.save();

    const again = await createInvoiceFromVisit(String(visit._id), doctorUserId);
    expect(again.existed).toBe(false);
    expect(String(again.invoice._id)).not.toBe(String(first.invoice._id));
  });
});
