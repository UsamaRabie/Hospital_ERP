/**
 * CONCURRENCY PROOF — Inpatient Management under parallel load (Phase 16)
 * ======================================================================
 * Proves the atomic bed-claim / patient-guard designs hold under races
 * (Standalone Mongo — no transactions; safety comes from guarded conditional
 * findOneAndUpdate + sparse-unique indexes):
 *
 *   A) 5 workers admit DIFFERENT patients to the SAME bed at once:
 *        - exactly ONE admission wins; bed holds exactly ONE active admission
 *   B) 3 workers admit the SAME patient to DIFFERENT beds at once:
 *        - exactly ONE admission wins; patient has exactly ONE active admission
 *   C) 2 workers complete two transfers onto the SAME destination bed:
 *        - exactly ONE completes; destination bed has exactly ONE occupant
 *   D) 2 workers schedule the SAME (medication, scheduledAt, dose):
 *        - exactly ONE schedules (idempotency via unique index)
 *
 * Run: npx ts-node src/scripts/concurrent-inpatient.ts
 */
import mongoose from 'mongoose';
import User from '../models/User';
import Patient from '../models/Patient';
import Bed from '../models/Bed';
import InpatientAdmission from '../models/InpatientAdmission';
import { PERMISSIONS as P } from '../constants/permissions';
import * as wardSvc from '../services/inpatientWardService';
import * as admSvc from '../services/inpatientAdmissionService';
import * as clinSvc from '../services/inpatientClinicalService';

const P_LOCAL = {
  VIEW: P.INPATIENT_VIEW,
  REQ: P.INPATIENT_ADMISSION_REQUEST,
  BED_VIEW: P.INPATIENT_BED_VIEW,
  CLIN_VIEW: P.INPATIENT_CLINICAL_VIEW,
  CLIN_WRITE: P.INPATIENT_CLINICAL_WRITE,
  VITALS: P.INPATIENT_VITALS_WRITE,
  MED: P.INPATIENT_MEDICATION_ADMIN,
  NURSE_ASSIGN: P.INPATIENT_NURSE_ASSIGN,
  TR_REQ: P.INPATIENT_TRANSFER_REQUEST,
  SUMMARY: P.INPATIENT_DISCHARGE_SUMMARY,
  DISCHARGE: P.INPATIENT_DISCHARGE,
  TR_APPROVE: P.INPATIENT_TRANSFER_APPROVE,
  DOC_ASSIGN: P.INPATIENT_DOCTOR_ASSIGN,
};

const MONGO_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/doctors-zone';
const TAG = `CONC-IP-${Date.now()}`;
const fakeReq = { user: { id: '0'.repeat(24), role: 'system', permissions: [] }, headers: {}, ip: '127.0.0.1' } as never;

let pass = 0;
let fail = 0;
function check(name: string, cond: boolean, detail?: unknown): void {
  if (cond) { pass++; console.log(`[  PASS  ] ${name}`); }
  else { fail++; console.log(`[  FAIL  ] ${name}${detail !== undefined ? `: ${JSON.stringify(detail).slice(0, 220)}` : ''}`); }
}

async function main(): Promise<void> {
  await mongoose.connect(MONGO_URI);
  console.log('\n════════════════════════════════════════');
  console.log('  INPATIENT CONCURRENCY PROOF (Phase 16)');
  console.log(`  tag=${TAG}`);
  console.log('════════════════════════════════════════\n');

  const adminActor = { id: 'a'.repeat(24), role: 'hospital_admin', permissions: Object.values(P) };
  const nurseActor = { id: 'b'.repeat(24), role: 'nurse', permissions: [P_LOCAL.VIEW, P_LOCAL.BED_VIEW, P_LOCAL.CLIN_VIEW, P_LOCAL.VITALS, P_LOCAL.NURSE_ASSIGN, P_LOCAL.MED, P_LOCAL.REQ, P_LOCAL.TR_REQ] };

  const branch = await (await import('../models/Branch')).default.create({ name: 'فرع سباق', code: `CIP-${Date.now()}`, isActive: true });
  const branchId = String(branch._id);
  const ward = await wardSvc.createWard(fakeReq, adminActor, { wardCode: `CW${Date.now()}`, name: 'جناح سباق', branch: branchId, wardType: 'general' });
  const wardId = String(ward._id);

  /* ── A) same-bed admits ──────────────────────────────────────────── */
  console.log('\n▶ A — 5 workers admit different patients to the SAME bed');
  const room = await wardSvc.createRoom(fakeReq, adminActor, { roomNumber: `CR${Date.now()}`, ward: wardId, capacity: 8 });
  const bed = await wardSvc.createBed(fakeReq, adminActor, { bedNumber: `A${Date.now()}`, room: String(room._id) });
  const patients = await Promise.all(
    [1, 2, 3, 4, 5].map(async (i) => {
      const u = await User.create({ name: `سباق أ${i}`, email: `cipa${Date.now()}-${i}@test.local`, password: 'Admin@123456', role: 'patient', isVerified: true, isActive: true });
      return Patient.create({ user: u._id, mrn: `MRN-A${Date.now()}-${i}`, source: 'system', gender: 'ذكر' });
    })
  );
  const resultsA = await Promise.allSettled(
    patients.map((p) => admSvc.admitPatient(fakeReq, adminActor, { patient: String(p._id), branch: branchId, bed: String(bed._id), admissionReason: 'سباق سرير' }))
  );
  const winnersA = resultsA.filter((r) => r.status === 'fulfilled').length;
  const bedDocA = await Bed.findById(bed._id).lean();
  const activeCountA = await InpatientAdmission.countDocuments({ bed: bed._id, activeFlag: true });
  check('exactly one same-bed admit wins', winnersA === 1, resultsA.map((r) => r.status));
  check('bed points to exactly one active admission', activeCountA === 1 && !!bedDocA?.currentAdmission, { activeCountA, currentAdmission: bedDocA?.currentAdmission });

  /* ── B) same-patient admits ──────────────────────────────────────── */
  console.log('\n▶ B — 3 workers admit the SAME patient to different beds');
  const roomB = await wardSvc.createRoom(fakeReq, adminActor, { roomNumber: `CRB${Date.now()}`, ward: wardId, capacity: 8 });
  const bedsB = await Promise.all([1, 2, 3].map((i) => wardSvc.createBed(fakeReq, adminActor, { bedNumber: `B${i}${Date.now()}`, room: String(roomB._id) })));
  const patU = await User.create({ name: 'مريض سباق ب', email: `cipb${Date.now()}@test.local`, password: 'Admin@123456', role: 'patient', isVerified: true, isActive: true });
  const patB = await Patient.create({ user: patU._id, mrn: `MRN-B${Date.now()}`, source: 'system', gender: 'أنثى' });
  const resultsB = await Promise.allSettled(
    bedsB.map((b) => admSvc.admitPatient(fakeReq, adminActor, { patient: String(patB._id), branch: branchId, bed: String(b._id), admissionReason: 'سباق مريض' }))
  );
  const winnersB = resultsB.filter((r) => r.status === 'fulfilled').length;
  const activeCountB = await InpatientAdmission.countDocuments({ patient: patB._id, activeFlag: true });
  check('exactly one same-patient admit wins', winnersB === 1, resultsB.map((r) => r.status));
  check('patient has exactly one active admission', activeCountB === 1, activeCountB);

  /* ── C) same-destination transfer completion ─────────────────────── */
  console.log('\n▶ C — 2 workers complete transfers onto the SAME bed');
  const roomC = await wardSvc.createRoom(fakeReq, adminActor, { roomNumber: `CRC${Date.now()}`, ward: wardId, capacity: 8 });
  const [srcBed1, srcBed2, destBed] = await Promise.all([
    wardSvc.createBed(fakeReq, adminActor, { bedNumber: `C1${Date.now()}`, room: String(roomC._id) }),
    wardSvc.createBed(fakeReq, adminActor, { bedNumber: `C2${Date.now()}`, room: String(roomC._id) }),
    wardSvc.createBed(fakeReq, adminActor, { bedNumber: `C3${Date.now()}`, room: String(roomC._id) }),
  ]);
  // two active admissions on two source beds (via service so bed state is set)
  const mkAdm = async (name: string, bedDoc: { _id: unknown }) => {
    const u = await User.create({ name, email: `cipc${Date.now()}-${name}@test.local`, password: 'Admin@123456', role: 'patient', isVerified: true, isActive: true });
    const p = await Patient.create({ user: u._id, mrn: `MRN-C${Date.now()}-${name}`, source: 'system', gender: 'ذكر' });
    return admSvc.admitPatient(fakeReq, adminActor, { patient: String(p._id), branch: branchId, bed: String(bedDoc._id), admissionReason: 'نقل' });
  };
  const admC1 = await mkAdm('سعد', srcBed1);
  const admC2 = await mkAdm('نور', srcBed2);
  const t1 = await admSvc.requestTransfer(fakeReq, adminActor, { admission: String(admC1._id), toBed: String(destBed._id), reason: 'نقل' });
  const t2 = await admSvc.requestTransfer(fakeReq, adminActor, { admission: String(admC2._id), toBed: String(destBed._id), reason: 'نقل' });
  await admSvc.approveTransfer(fakeReq, adminActor, String(t1._id));
  await admSvc.approveTransfer(fakeReq, adminActor, String(t2._id));
  const resultsC = await Promise.allSettled([
    admSvc.completeTransfer(fakeReq, adminActor, String(t1._id)),
    admSvc.completeTransfer(fakeReq, adminActor, String(t2._id)),
  ]);
  const completedC = resultsC.filter((r) => r.status === 'fulfilled').length;
  const destCountC = await InpatientAdmission.countDocuments({ bed: destBed._id, activeFlag: true });
  check('exactly one destination transfer completes', completedC === 1, resultsC.map((r) => r.status));
  check('destination bed has exactly one occupant', destCountC === 1, destCountC);

  /* ── D) medication schedule idempotency ──────────────────────────── */
  console.log('\n▶ D — 2 workers schedule the SAME dose at the SAME time');
  const roomD = await wardSvc.createRoom(fakeReq, adminActor, { roomNumber: `CRD${Date.now()}`, ward: wardId, capacity: 2 });
  const bedD = await wardSvc.createBed(fakeReq, adminActor, { bedNumber: `D${Date.now()}`, room: String(roomD._id) });
  const dU = await User.create({ name: 'مريض دواء', email: `cipd${Date.now()}@test.local`, password: 'Admin@123456', role: 'patient', isVerified: true, isActive: true });
  const dP = await Patient.create({ user: dU._id, mrn: `MRN-D${Date.now()}`, source: 'system', gender: 'ذكر' });
  const admD = await admSvc.admitPatient(fakeReq, adminActor, { patient: String(dP._id), branch: branchId, bed: String(bedD._id), admissionReason: 'دواء' });
  const med = await (await import('../models/Medication')).default.create({ code: `MED-CIP-${Date.now()}`, genericName: 'سباق', dosageForm: 'tablet', route: 'oral', active: true, requiresPrescription: true, controlled: false });
  const ts = new Date().toISOString();
  const resultsD = await Promise.allSettled([
    clinSvc.scheduleMedication(fakeReq, nurseActor, { admission: String(admD._id), medication: String(med._id), dose: '500mg', scheduledAt: ts }),
    clinSvc.scheduleMedication(fakeReq, nurseActor, { admission: String(admD._id), medication: String(med._id), dose: '500mg', scheduledAt: ts }),
  ]);
  const fulfilledD = resultsD.filter((r) => r.status === 'fulfilled').length;
  check('exactly one duplicate dose schedules', fulfilledD === 1, resultsD.map((r) => r.status));

  await mongoose.disconnect();
  console.log('\n════════════════════════════════════════');
  console.log(`  RESULT: ${pass} passed, ${fail} failed`);
  console.log('════════════════════════════════════════');
  if (fail > 0) process.exit(1);
}

main().catch((e) => { console.error(e); process.exit(1); });
