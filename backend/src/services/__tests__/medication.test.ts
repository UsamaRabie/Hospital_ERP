import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

import User from '../../models/User';
import Doctor from '../../models/Doctor';
import Patient from '../../models/Patient';
import Medication from '../../models/Medication';
import Prescription from '../../models/Prescription';
import Visit from '../../models/Visit';

import {
  createMedication,
  updateMedication,
  archiveMedication,
  getMedication,
  listMedications,
  countPrescriptionsReferencing,
} from '../../controllers/medicationController';
import { resolveItems } from '../prescriptionService';
import { normalizeMedicationName } from '../../models/Medication';

/* DB-backed unit tests for the medication catalog (master data).
   Runs against a scratch local database — never touches doctors-zone. */
const TEST_URI = 'mongodb://localhost:27017/dz-pharmacy-test';

let adminId = '';
let paracetamolId = '';
let archivedMedId = '';

/* Minimal req/res stubs so controller functions are testable without HTTP */
function mkReq(overrides: Record<string, unknown> = {}): any {
  return {
    user: { id: adminId, role: 'hospital_admin' },
    body: {},
    query: {},
    params: {},
    ...overrides,
  };
}

function mkRes(): { res: any; status: (n: number) => any; json: (d: unknown) => any; body: () => any } {
  const state: any = { statusCode: 0, payload: null };
  const res: any = {
    statusCode: 0,
    jsonBody: null as any,
    status(code: number) {
      state.statusCode = code;
      this.statusCode = code;
      return this;
    },
    json(payload: unknown) {
      /* Express sends res.json() with implicit HTTP 200 */
      if (!state.statusCode) state.statusCode = 200;
      state.payload = payload;
      return this;
    },
  };
  return {
    res,
    status: (n: number) => res.status(n),
    json: (d: unknown) => res.json(d),
    body: () => ({ statusCode: state.statusCode, payload: state.payload }),
  };
}

async function callController(fn: (req: any, res: any, next: any) => Promise<void>, req: any) {
  const r = mkRes();
  let thrown: unknown = null;
  await fn(req, r.res, (e: unknown) => {
    thrown = e;
  });
  if (thrown) {
    /* Surface controller errors instead of masking them as statusCode=0 */
    throw thrown;
  }
  return { ...r.body() };
}

beforeAll(async () => {
  await mongoose.connect(TEST_URI);
  await mongoose.connection.dropDatabase();
  await Promise.all([Medication.syncIndexes(), Prescription.syncIndexes(), Visit.syncIndexes()]);

  const admin = await User.create({
    name: 'مدير تجربة',
    email: 'pharm-admin@test.local',
    password: await bcrypt.hash('123456', 10),
    role: 'hospital_admin',
  });
  adminId = String(admin._id);

  const med1 = await Medication.create({
    code: 'med-para500',
    genericName: 'باراسيتامول',
    brandName: 'بانادول',
    strength: '500mg',
    dosageForm: 'tablet',
    route: 'oral',
    createdBy: adminId,
  });
  paracetamolId = String(med1._id);

  const med2 = await Medication.create({
    code: 'MED-OLD',
    genericName: 'دواء مؤرشف',
    dosageForm: 'capsule',
    route: 'oral',
    active: false,
    createdBy: adminId,
  });
  archivedMedId = String(med2._id);
});

afterAll(async () => {
  await mongoose.disconnect();
});

describe('normalizeMedicationName', () => {
  it('lowercases and collapses whitespace', () => {
    expect(normalizeMedicationName('  Paracetamol   500 ')).toBe('paracetamol 500');
  });

  it('keeps Arabic text intact while trimming', () => {
    expect(normalizeMedicationName(' باراسيتامول  ')).toBe('باراسيتامول');
  });
});

describe('createMedication', () => {
  it('creates with an uppercased code and normalized shadows stored', async () => {
    const { statusCode } = await callController(createMedication, mkReq({
      body: {
        code: 'ibu-400x',
        genericName: 'ايبوبروفين',
        brandName: 'بروفين',
        dosageForm: 'tablet',
        route: 'oral',
      },
    }));
    expect(statusCode).toBe(201);
    const raw = await mongoose.connection.db!.collection('medications').findOne({ code: 'IBU-400X' }) as any;
    expect(raw).toBeTruthy();
    expect(raw.genericNameNormalized).toBe('ايبوبروفين');
    expect(raw.brandNameNormalized).toBe('بروفين');
  });

  it('rejects duplicates of ACTIVE entries by normalized generic name (409)', async () => {
    const { statusCode, payload } = await callController(createMedication, mkReq({
      body: {
        code: 'MED-PARA-COPY',
        genericName: 'باراسيتامول',
        dosageForm: 'syrup',
        route: 'oral',
      },
    }));
    expect(statusCode).toBe(409);
    expect((payload as any)?.code).toBe('MEDICATION_DUPLICATE');
  });

  it('allows recreating the same name once the old entry is archived', async () => {
    const { statusCode } = await callController(createMedication, mkReq({
      body: {
        code: 'MED-NEW-NAME',
        genericName: 'دواء مؤرشف',
        dosageForm: 'tablet',
        route: 'oral',
      },
    }));
    expect(statusCode).toBe(201);
  });

  it('rejects invalid enum values through schema validation', async () => {
    await expect(
      Medication.create({
        code: 'MED-BADFORM',
        genericName: 'تجربة شكل غير صالح',
        dosageForm: 'teleportation',
        route: 'oral',
      })
    ).rejects.toThrow();
  });
});

describe('updateMedication / archiveMedication / getMedication', () => {
  it('updates fields and stamps updatedBy', async () => {
    const { statusCode, payload } = await callController(updateMedication, mkReq({
      params: { id: paracetamolId },
      body: { strength: '650mg', instructions: 'قرص كل 6 ساعات' },
    }));
    expect(statusCode).toBe(200);
    expect((payload as any).medication.strength).toBe('650mg');
    expect(String((payload as any).medication.updatedBy)).toBe(adminId);
  });

  it('returns 404 MEDICATION_NOT_FOUND for unknown ids on update', async () => {
    const fake = new mongoose.Types.ObjectId().toString();
    const { statusCode, payload } = await callController(updateMedication, mkReq({
      params: { id: fake },
      body: { strength: '1g' },
    }));
    expect(statusCode).toBe(404);
    expect((payload as any)?.code).toBe('MEDICATION_NOT_FOUND');
  });

  it('archives (soft) and unarchives via toggle — history is never destroyed', async () => {
    const first = await callController(archiveMedication, mkReq({ params: { id: paracetamolId } }));
    expect(first.statusCode).toBe(200);
    expect((first.payload as any).medication.active).toBe(false);

    const second = await callController(archiveMedication, mkReq({ params: { id: paracetamolId } }));
    expect((second.payload as any).medication.active).toBe(true);
  });

  it('getMedication returns 404 for a missing document', async () => {
    const fake = new mongoose.Types.ObjectId().toString();
    const { statusCode } = await callController(getMedication, mkReq({ params: { id: fake } }));
    expect(statusCode).toBe(404);
  });
});

describe('listMedications', () => {
  it('searches by normalized name prefix across generic and brand names', async () => {
    const { payload } = await callController(listMedications, mkReq({ query: { q: 'بارا' } }));
    const meds = (payload as any).medications;
    expect(meds.some((m: any) => String(m._id) === paracetamolId)).toBe(true);
    /* toJSON strips internal shadows */
    const serialized = JSON.parse(JSON.stringify(meds.find((m: any) => String(m._id) === paracetamolId)));
    expect(serialized.genericNameNormalized).toBeUndefined();
    expect(serialized.brandNameNormalized).toBeUndefined();
  });

  it('filters by active=false to show only archived entries', async () => {
    const { payload } = await callController(listMedications, mkReq({ query: { active: 'false' } }));
    const meds = (payload as any).medications;
    expect(meds.length).toBeGreaterThan(0);
    expect(meds.every((m: any) => m.active === false)).toBe(true);
  });

  it('clamps oversized limits to MAX_LIMIT=100 in pagination meta', async () => {
    const { payload } = await callController(listMedications, mkReq({ query: { limit: '5000' } }));
    expect((payload as any).pagination.limit).toBe(100);
  });

  it('paginates with page metadata', async () => {
    const { payload } = await callController(listMedications, mkReq({ query: { page: '1', limit: '2' } }));
    expect((payload as any).pagination).toMatchObject({ page: 1, limit: 2 });
    expect((payload as any).medications.length).toBeLessThanOrEqual(2);
  });
});

describe('catalog ↔ prescription integration', () => {
  it('resolveItems builds server-side snapshots from the catalog', async () => {
    const items = await resolveItems([
      { medicationId: paracetamolId, dosage: 'قرص', frequency: 'كل 8 ساعات', quantity: 3 },
    ]);
    expect(items[0].snapshot?.code).toBe('MED-PARA500');
    expect(items[0].medication).toContain('باراسيتامول');
    expect(items[0].quantity).toBe(3);
  });

  it('resolveItems blocks archived catalog medications', async () => {
    await expect(resolveItems([{ medicationId: archivedMedId, dosage: 'x', frequency: 'y' }])).rejects.toMatchObject({
      code: 'MEDICATION_INACTIVE',
    });
  });

  it('resolveItems rejects out-of-range quantities', async () => {
    await expect(
      resolveItems([{ medication: 'نص حر', dosage: 'a', frequency: 'b', quantity: 0 }])
    ).rejects.toMatchObject({ code: 'INVALID_QUANTITY' });
    await expect(
      resolveItems([{ medication: 'نص حر', dosage: 'a', frequency: 'b', quantity: 1001 }])
    ).rejects.toMatchObject({ code: 'INVALID_QUANTITY' });
  });

  it('countPrescriptionsReferencing counts linked prescription items', async () => {
    const docUser = await User.create({
      name: 'د. وصفات',
      email: 'rx-doctor@test.local',
      password: await bcrypt.hash('123456', 10),
      role: 'doctor',
    });
    const doctorDoc = await Doctor.create({ user: String(docUser._id) });
    const pUser = await User.create({
      name: 'مريض وصفات',
      email: 'rx-patient@test.local',
      password: await bcrypt.hash('123456', 10),
      role: 'patient',
    });
    const patientDoc = await Patient.create({ user: String(pUser._id), gender: 'ذكر' });

    await Prescription.create({
      patient: patientDoc._id,
      doctor: doctorDoc._id,
      status: 'draft',
      items: [
        {
          medicationId: paracetamolId,
          medication: 'باراسيتامول (بانادول)',
          dosage: 'قرص',
          frequency: 'مرتين',
          quantity: 2,
          remainingQuantity: 0,
        },
      ],
      createdBy: adminId,
    });

    expect(await countPrescriptionsReferencing(paracetamolId)).toBe(1);
  });

  it('unique code index rejects duplicate codes at DB level (E11000)', async () => {
    await expect(
      Medication.create({
        code: 'MED-PARA500',
        genericName: 'محاولة تكرار الرمز',
        dosageForm: 'tablet',
        route: 'oral',
      })
    ).rejects.toThrow(/duplicate|E11000/i);
  });
});
