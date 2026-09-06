import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

import User from '../../models/User';
import Doctor from '../../models/Doctor';
import Patient from '../../models/Patient';
import Medication from '../../models/Medication';
import Prescription, { IPrescriptionDocument } from '../../models/Prescription';

import { dispensePrescription, cancelDispensing } from '../dispensingService';
import { atomicDecrementItem } from '../dispensingService';

/* DB-backed unit tests for ATOMIC dispensing (Phase 6 core guarantee).
   Scratch local database — never touches doctors-zone. */
const TEST_URI = 'mongodb://localhost:27017/dz-dispensing-test';

let pharmacistId = '';
let doctorId = '';
let patientId = '';
let medAId = '';
let medBId = '';

beforeAll(async () => {
  await mongoose.connect(TEST_URI);
  await mongoose.connection.dropDatabase();
  await Promise.all([Prescription.syncIndexes(), Dispensing_syncIndexes()]);

  const ph = await User.create({
    name: 'صيدلي تجربة',
    email: 'disp-pharm@test.local',
    password: await bcrypt.hash('123456', 10),
    role: 'pharmacist',
  });
  pharmacistId = String(ph._id);

  const docUser = await User.create({
    name: 'د. صرف',
    email: 'disp-doctor@test.local',
    password: await bcrypt.hash('123456', 10),
    role: 'doctor',
  });
  const doctorDoc = await Doctor.create({ user: String(docUser._id) });
  doctorId = String(doctorDoc._id);

  const pUser = await User.create({
    name: 'مريض صرف',
    email: 'disp-patient@test.local',
    password: await bcrypt.hash('123456', 10),
    role: 'patient',
  });
  const patientDoc = await Patient.create({ user: String(pUser._id), gender: 'ذكر' });
  patientId = String(patientDoc._id);

  const medA = await Medication.create({
    code: 'MED-A',
    genericName: 'دواء ألفاء',
    dosageForm: 'tablet',
    route: 'oral',
  });
  medAId = String(medA._id);
  const medB = await Medication.create({
    code: 'MED-B',
    genericName: 'دواء باء',
    dosageForm: 'capsule',
    route: 'oral',
  });
  medBId = String(medB._id);
});

afterAll(async () => {
  await mongoose.disconnect();
});

async function Dispensing_syncIndexes() {
  const Dispensing = (await import('../../models/Dispensing')).default;
  await Dispensing.syncIndexes();
}

/** Creates an ISSUED prescription with counters armed and returns it + item ids.
    Items linked to the catalog carry server-style identity snapshots. */
async function mkIssued(
  items: Array<{ medicationId?: string; medication: string; quantity: number }>
): Promise<{ rx: IPrescriptionDocument; itemIds: string[] }> {
  const rx = await Prescription.create({
    patient: patientId,
    doctor: doctorId,
    status: 'issued',
    prescriptionNumber: `RX-TEST-${String(Date.now())}-${Math.floor(Math.random() * 100000)}`,
    issuedAt: new Date(),
    issuedBy: pharmacistId,
    items: items.map((i) => ({
      ...(i.medicationId ? { medicationId: i.medicationId } : {}),
      medication: i.medication,
      ...(i.medicationId
        ? {
            snapshot: {
              code: i.medicationId === medAId ? 'MED-A' : 'MED-B',
              genericName: i.medication,
              dosageForm: 'tablet',
              route: 'oral',
            },
          }
        : {}),
      dosage: 'قرص',
      frequency: 'مرتين يومياً',
      quantity: i.quantity,
      remainingQuantity: i.quantity,
    })),
    createdBy: pharmacistId,
  });
  return { rx, itemIds: rx.items.map((i) => String(i._id)) };
}

describe('dispensePrescription — happy paths', () => {
  it('full single-item dispense flips the prescription to dispensed', async () => {
    const { rx, itemIds } = await mkIssued([{ medication: 'دواء كامل', quantity: 5 }]);
    const { dispensing, duplicate } = await dispensePrescription({
      prescriptionId: String(rx._id),
      pharmacistUserId: pharmacistId,
      lines: [{ itemId: itemIds[0], quantity: 5 }],
    });
    expect(duplicate).toBe(false);
    expect(dispensing.status).toBe('completed');
    expect(dispensing.items[0].remainingAfter).toBe(0);

    const fresh = await Prescription.findById(rx._id);
    expect(fresh!.status).toBe('dispensed');
    expect(fresh!.items[0].remainingQuantity).toBe(0);
    void itemIds;
  });

  it('partial fill produces partially_dispensed with accurate remainingAfter', async () => {
    const { rx, itemIds } = await mkIssued([{ medication: 'دواء جزئي', quantity: 10 }]);
    const { dispensing } = await dispensePrescription({
      prescriptionId: String(rx._id),
      pharmacistUserId: pharmacistId,
      lines: [{ itemId: itemIds[0], quantity: 4 }],
    });
    expect(dispensing.items[0].remainingAfter).toBe(6);

    const fresh = await Prescription.findById(rx._id);
    expect(fresh!.status).toBe('partially_dispensed');
    expect(fresh!.items[0].remainingQuantity).toBe(6);
  });

  it('sequential partial fills completing every item end at dispensed', async () => {
    const { rx, itemIds } = await mkIssued([{ medication: 'دواء متتابع', quantity: 3 }]);
    await dispensePrescription({
      prescriptionId: String(rx._id),
      pharmacistUserId: pharmacistId,
      lines: [{ itemId: itemIds[0], quantity: 2 }],
    });
    await dispensePrescription({
      prescriptionId: String(rx._id),
      pharmacistUserId: pharmacistId,
      lines: [{ itemId: itemIds[0], quantity: 1 }],
    });
    const fresh = await Prescription.findById(rx._id);
    expect(fresh!.status).toBe('dispensed');
  });

  it('multi-item orders decrement only requested lines and snapshot identity', async () => {
    const { rx, itemIds } = await mkIssued([
      { medicationId: medAId, medication: 'ألفاء', quantity: 7 },
      { medicationId: medBId, medication: 'باء', quantity: 9 },
    ]);
    const { dispensing } = await dispensePrescription({
      prescriptionId: String(rx._id),
      pharmacistUserId: pharmacistId,
      lines: [
        { itemId: itemIds[0], quantity: 2 },
        { itemId: itemIds[1], quantity: 3 },
      ],
    });
    expect(dispensing.items).toHaveLength(2);
    expect(String(dispensing.items[0].snapshot.code)).toBe('MED-A');
    expect(String((dispensing.items[0] as any).medicationId)).toBe(medAId);
    expect(dispensing.items[0].prescribedQuantity).toBe(7);
    expect(dispensing.items[0].dispensedQuantity).toBe(2);

    const fresh = await Prescription.findById(rx._id);
    expect(fresh!.items.map((i) => i.remainingQuantity)).toEqual([5, 6]);
  });

  it('records the dispensing pharmacist', async () => {
    const { rx, itemIds } = await mkIssued([{ medication: 'دواء صيدلاني', quantity: 2 }]);
    const { dispensing } = await dispensePrescription({
      prescriptionId: String(rx._id),
      pharmacistUserId: pharmacistId,
      lines: [{ itemId: itemIds[0], quantity: 1 }],
    });
    expect(String(dispensing.dispensedBy)).toBe(pharmacistId);
    expect(dispensing.completedAt).toBeTruthy();
  });
});

describe('dispensePrescription — guards', () => {
  it('rejects over-quantity BEFORE writing anything (state untouched)', async () => {
    const { rx, itemIds } = await mkIssued([{ medication: 'دواء محدود', quantity: 2 }]);
    await expect(
      dispensePrescription({
        prescriptionId: String(rx._id),
        pharmacistUserId: pharmacistId,
        lines: [{ itemId: itemIds[0], quantity: 3 }],
      })
    ).rejects.toMatchObject({ code: 'DISPENSE_QUANTITY_EXCEEDED' });

    const fresh = await Prescription.findById(rx._id);
    expect(fresh!.items[0].remainingQuantity).toBe(2);
    expect(fresh!.status).toBe('issued');
  });

  it('rejects dispensing a DRAFT prescription', async () => {
    const rx = await Prescription.create({
      patient: patientId,
      doctor: doctorId,
      status: 'draft',
      items: [{ medication: 'مسودة', dosage: 'x', frequency: 'y', quantity: 5, remainingQuantity: 0 }],
      createdBy: pharmacistId,
    });
    await expect(
      dispensePrescription({
        prescriptionId: String(rx._id),
        pharmacistUserId: pharmacistId,
        lines: [{ itemId: String(rx.items[0]._id), quantity: 1 }],
      })
    ).rejects.toMatchObject({ code: 'PRESCRIPTION_NOT_ACTIONABLE', statusCode: 409 });
  });

  it('rejects dispensing a CANCELLED prescription', async () => {
    const { rx, itemIds } = await mkIssued([{ medication: 'ملغاة', quantity: 4 }]);
    await Prescription.updateOne(
      { _id: rx._id },
      { $set: { status: 'cancelled', isCancelled: true, cancelledAt: new Date() } }
    );
    await expect(
      dispensePrescription({
        prescriptionId: String(rx._id),
        pharmacistUserId: pharmacistId,
        lines: [{ itemId: itemIds[0], quantity: 1 }],
      })
    ).rejects.toMatchObject({ code: 'PRESCRIPTION_NOT_ACTIONABLE' });
  });

  it('rejects re-dispensing an already fully DISPENSED prescription', async () => {
    const { rx, itemIds } = await mkIssued([{ medication: 'مكتملة', quantity: 2 }]);
    await dispensePrescription({
      prescriptionId: String(rx._id),
      pharmacistUserId: pharmacistId,
      lines: [{ itemId: itemIds[0], quantity: 2 }],
    });
    await expect(
      dispensePrescription({
        prescriptionId: String(rx._id),
        pharmacistUserId: pharmacistId,
        lines: [{ itemId: itemIds[0], quantity: 1 }],
      })
    ).rejects.toMatchObject({ code: 'PRESCRIPTION_NOT_ACTIONABLE' });
  });

  it('rejects items that do not belong to the prescription', async () => {
    const { rx } = await mkIssued([{ medication: 'وصفة أولى', quantity: 3 }]);
    const other = await mkIssued([{ medication: 'وصفة أخرى', quantity: 3 }]);
    await expect(
      dispensePrescription({
        prescriptionId: String(rx._id),
        pharmacistUserId: pharmacistId,
        lines: [{ itemId: other.itemIds[0], quantity: 1 }],
      })
    ).rejects.toMatchObject({ code: 'ITEM_NOT_IN_PRESCRIPTION' });
  });

  it('rejects duplicate lines targeting the same item in one request', async () => {
    const { rx, itemIds } = await mkIssued([{ medication: 'مكرر', quantity: 10 }]);
    await expect(
      dispensePrescription({
        prescriptionId: String(rx._id),
        pharmacistUserId: pharmacistId,
        lines: [
          { itemId: itemIds[0], quantity: 1 },
          { itemId: itemIds[0], quantity: 2 },
        ],
      })
    ).rejects.toMatchObject({ code: 'DUPLICATE_LINE' });
  });

  it('rejects empty or oversized line arrays', async () => {
    const { rx, itemIds } = await mkIssued([{ medication: 'حدود', quantity: 5 }]);
    await expect(
      dispensePrescription({
        prescriptionId: String(rx._id),
        pharmacistUserId: pharmacistId,
        lines: [],
      })
    ).rejects.toMatchObject({ code: 'DISPENSE_LINES_REQUIRED' });

    const tooMany = Array.from({ length: 31 }, (_, i) => ({
      itemId: itemIds[0],
      quantity: 1,
      _pad: i,
    }));
    await expect(
      dispensePrescription({
        prescriptionId: String(rx._id),
        pharmacistUserId: pharmacistId,
        lines: tooMany as any,
      })
    ).rejects.toMatchObject({ code: 'TOO_MANY_LINES' });
  });

  it('rejects non-integer / zero quantities', async () => {
    const { rx, itemIds } = await mkIssued([{ medication: 'كميات', quantity: 5 }]);
    for (const bad of [0, -2, 2.5]) {
      await expect(
        dispensePrescription({
          prescriptionId: String(rx._id),
          pharmacistUserId: pharmacistId,
          lines: [{ itemId: itemIds[0], quantity: bad as number }],
        })
      ).rejects.toMatchObject({ statusCode: 400 });
    }
  });
});

describe('atomicity under concurrency', () => {
  it('atomicDecrementItem guard loses exactly when units are insufficient', async () => {
    const { rx, itemIds } = await mkIssued([{ medication: 'حارس', quantity: 2 }]);
    const rxOid = new mongoose.Types.ObjectId(String(rx._id));
    const itemOid = new mongoose.Types.ObjectId(itemIds[0]);

    const first = await atomicDecrementItem(rxOid, itemOid, 2, ['issued']);
    expect(first).toBe(0);
    /* Item now exhausted → same call must NOT match again */
    const second = await atomicDecrementItem(rxOid, itemOid, 2, ['issued', 'partially_dispensed']);
    expect(second).toBeNull();
  });

  it('TEN concurrent full-quantity requests vs remaining=10 → EXACTLY ONE wins', async () => {
    const { rx, itemIds } = await mkIssued([{ medication: 'سباق العشرة', quantity: 10 }]);

    const attempts = Array.from({ length: 10 }, (_, i) =>
      dispensePrescription({
        prescriptionId: String(rx._id),
        pharmacistUserId: pharmacistId,
        idempotencyKey: `race-${String(rx._id)}-${i}`,
        lines: [{ itemId: itemIds[0], quantity: 10 }],
      }).then(
        (r) => ({ ok: true as const, id: String(r.dispensing._id) }),
        (e) => ({ ok: false as const, code: e.code as string })
      )
    );

    const results = await Promise.all(attempts);
    const winners = results.filter((r) => r.ok);
    const losers = results.filter((r) => !r.ok) as Array<{ ok: false; code: string }>;

    expect(winners).toHaveLength(1);
    expect(losers).toHaveLength(9);
    for (const l of losers) {
      /* Losers racing BEFORE the winner's commit hit the atomic guard;
         ones arriving AFTER see the already-dispensed state gate */
      expect(['DISPENSE_QUANTITY_EXCEEDED', 'DISPENSING_CONFLICT', 'PRESCRIPTION_NOT_ACTIONABLE']).toContain(l.code);
    }

    const fresh = await Prescription.findById(rx._id);
    expect(fresh!.status).toBe('dispensed');
    expect(fresh!.items[0].remainingQuantity).toBe(0);

    const Dispensing = (await import('../../models/Dispensing')).default;
    expect(await Dispensing.countDocuments({ prescriptionId: rx._id })).toBe(1);
  });

  it('idempotencyKey retries return the SAME record without duplicating', async () => {
    const { rx, itemIds } = await mkIssued([{ medication: 'إعادة آمنة', quantity: 8 }]);
    const key = `retry-${String(rx._id)}`;
    const first = await dispensePrescription({
      prescriptionId: String(rx._id),
      pharmacistUserId: pharmacistId,
      idempotencyKey: key,
      lines: [{ itemId: itemIds[0], quantity: 3 }],
    });
    const retry = await dispensePrescription({
      prescriptionId: String(rx._id),
      pharmacistUserId: pharmacistId,
      idempotencyKey: key,
      lines: [{ itemId: itemIds[0], quantity: 3 }],
    });
    expect(retry.duplicate).toBe(true);
    expect(String(retry.dispensing._id)).toBe(String(first.dispensing._id));
  });
});

describe('cancelDispensing — corrections', () => {
  it('restores quantities and reverts status after cancelling a partial fill', async () => {
    const { rx, itemIds } = await mkIssued([{ medication: 'تصحيح جزئي', quantity: 6 }]);
    const { dispensing } = await dispensePrescription({
      prescriptionId: String(rx._id),
      pharmacistUserId: pharmacistId,
      lines: [{ itemId: itemIds[0], quantity: 6 }],
    });

    const { dispensing: cancelled, prescription } = await cancelDispensing({
      dispensingId: String(dispensing._id),
      userId: pharmacistId,
      reason: 'خطأ في الصرف',
    });
    expect(cancelled.status).toBe('cancelled');
    expect(cancelled.cancelReason).toBe('خطأ في الصرف');

    const fresh = await Prescription.findById(rx._id);
    expect(fresh!.items[0].remainingQuantity).toBe(6);
    expect(prescription!.status).toBe('issued'); // nothing left consumed
  });

  it('reverts fully-dispensed prescriptions back to partially_dispensed semantics correctly', async () => {
    const { rx, itemIds } = await mkIssued([
      { medication: 'متعدد أ', quantity: 4 },
      { medication: 'متعدد ب', quantity: 4 },
    ]);
    await dispensePrescription({
      prescriptionId: String(rx._id),
      pharmacistUserId: pharmacistId,
      lines: [{ itemId: itemIds[0], quantity: 4 }, { itemId: itemIds[1], quantity: 4 }],
    });
    let fresh = await Prescription.findById(rx._id);
    expect(fresh!.status).toBe('dispensed');

    const records = await (await import('../../models/Dispensing')).default.find({ prescriptionId: rx._id });
    await cancelDispensing({ dispensingId: String(records[0]._id), userId: pharmacistId });

    fresh = await Prescription.findById(rx._id);
    expect(fresh!.status).toBe('issued');
    expect(fresh!.items.map((i) => i.remainingQuantity)).toEqual([4, 4]);
  });

  it('double-cancel of the same dispensing is rejected', async () => {
    const { rx, itemIds } = await mkIssued([{ medication: 'إلغاء مزدوج', quantity: 3 }]);
    const { dispensing } = await dispensePrescription({
      prescriptionId: String(rx._id),
      pharmacistUserId: pharmacistId,
      lines: [{ itemId: itemIds[0], quantity: 1 }],
    });
    await cancelDispensing({ dispensingId: String(dispensing._id), userId: pharmacistId });
    await expect(
      cancelDispensing({ dispensingId: String(dispensing._id), userId: pharmacistId })
    ).rejects.toMatchObject({ code: 'DISPENSING_ALREADY_CANCELLED', statusCode: 409 });
  });

  it('cannot correct dispensings belonging to a cancelled prescription', async () => {
    const { rx, itemIds } = await mkIssued([{ medication: 'وصفة سُحبت', quantity: 5 }]);
    const { dispensing } = await dispensePrescription({
      prescriptionId: String(rx._id),
      pharmacistUserId: pharmacistId,
      lines: [{ itemId: itemIds[0], quantity: 2 }],
    });
    await Prescription.updateOne(
      { _id: rx._id },
      { $set: { status: 'cancelled', isCancelled: true, cancelledAt: new Date() } }
    );
    // restore counters manually to keep DB consistent with cancelled state
    await Prescription.updateOne({ _id: rx._id, 'items._id': itemIds[0] }, { $set: { 'items.$.remainingQuantity': 5 } });

    await expect(
      cancelDispensing({ dispensingId: String(dispensing._id), userId: pharmacistId })
    ).rejects.toMatchObject({ code: 'PRESCRIPTION_NOT_ACTIONABLE' });
  });

  it('unknown dispensing ids are 404', async () => {
    const fake = new mongoose.Types.ObjectId().toString();
    await expect(cancelDispensing({ dispensingId: fake, userId: pharmacistId })).rejects.toMatchObject({
      code: 'DISPENSING_NOT_FOUND',
      statusCode: 404,
    });
  });
});
