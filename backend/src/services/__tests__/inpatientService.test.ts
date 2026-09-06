import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import User from '../../models/User';
import Branch from '../../models/Branch';
import Patient from '../../models/Patient';
import Doctor from '../../models/Doctor';
import Employee from '../../models/Employee';
import Medication from '../../models/Medication';
import Ward from '../../models/Ward';
import Room from '../../models/Room';
import Bed from '../../models/Bed';
import AdmissionRequest from '../../models/AdmissionRequest';
import InpatientAdmission from '../../models/InpatientAdmission';
import BedTransfer from '../../models/BedTransfer';
import NurseAssignment from '../../models/NurseAssignment';
import InpatientEncounter from '../../models/InpatientEncounter';
import ProgressNote from '../../models/ProgressNote';
import InpatientVitalSign from '../../models/InpatientVitalSign';
import MedicationAdministration from '../../models/MedicationAdministration';
import DischargePlan from '../../models/DischargePlan';
import DischargeSummary from '../../models/DischargeSummary';
import { AppError } from '../invoiceService';
import * as wardSvc from '../inpatientWardService';
import * as admSvc from '../inpatientAdmissionService';
import * as clinSvc from '../inpatientClinicalService';
import * as disSvc from '../inpatientDischargeService';
import * as anSvc from '../inpatientAnalyticsService';

/* Phase 16 battery: ward/room/bed catalogue, atomic admission allocation,
   transfers, clinical charting, discharge, analytics + DB-level concurrency. */

const DB_NAME = 'dz-inpatient-test';
const MONGO_URI = `mongodb://localhost:27017/${DB_NAME}`;

const P = {
  VIEW: 'inpatient.view',
  REQ: 'inpatient.admission.request',
  APPROVE: 'inpatient.admission.approve',
  BED_VIEW: 'inpatient.bed.view',
  BED_MANAGE: 'inpatient.bed.manage',
  TR_REQ: 'inpatient.transfer.request',
  TR_APPROVE: 'inpatient.transfer.approve',
  DOC_ASSIGN: 'inpatient.doctor.assign',
  NURSE_ASSIGN: 'inpatient.nurse.assign',
  CLIN_VIEW: 'inpatient.clinical.view',
  CLIN_WRITE: 'inpatient.clinical.write',
  VITALS: 'inpatient.vitals.write',
  MED: 'inpatient.medication.admin',
  DISCHARGE: 'inpatient.discharge',
  SUMMARY: 'inpatient.discharge.summary',
  BILLING: 'inpatient.billing.view',
  ANALYTICS: 'inpatient.analytics.view',
};

const fakeReq = { user: { id: '0'.repeat(24), role: 'system', permissions: [] }, headers: {}, ip: '127.0.0.1' } as never;

let adminActor: { id: string; role: string; permissions: string[] };
let nurseActor: { id: string; role: string; permissions: string[] };
let doctorActor: { id: string; role: string; permissions: string[] };
let receptionActor: { id: string; role: string; permissions: string[] };
let financeActor: { id: string; role: string; permissions: string[] };

let branchId = '';
let wardId = '';
let roomId = '';
let bedAId = '';
let bedBId = '';
let room2Id = '';
let bedCId = '';
let patientAId = '';
let patientBId = '';
let patientCId = '';
let doctorId = '';
let doctor2Id = '';
let nurseEmpId = '';
let medId = '';

async function errCode(promise: Promise<unknown>): Promise<string | null> {
  try {
    await promise;
    return null;
  } catch (e) {
    return e instanceof AppError ? (e.code ?? 'NO_CODE') : 'THROWN';
  }
}

beforeAll(async () => {
  await mongoose.connect(MONGO_URI);
  await mongoose.connection.dropDatabase();
  await Promise.all([
    User.syncIndexes(), Branch.syncIndexes(), Patient.syncIndexes(), Doctor.syncIndexes(),
    Employee.syncIndexes(), Medication.syncIndexes(), Ward.syncIndexes(), Room.syncIndexes(),
    Bed.syncIndexes(), AdmissionRequest.syncIndexes(), InpatientAdmission.syncIndexes(),
    BedTransfer.syncIndexes(), NurseAssignment.syncIndexes(), InpatientEncounter.syncIndexes(),
    ProgressNote.syncIndexes(), InpatientVitalSign.syncIndexes(), MedicationAdministration.syncIndexes(),
    DischargePlan.syncIndexes(), DischargeSummary.syncIndexes(),
  ]);

  const adminUser = await User.create({ name: 'مدير', email: 'adm@ip.test', password: 'Passw0rd!x', role: 'hospital_admin', isVerified: true, isActive: true });
  const nurseUser = await User.create({ name: 'ممرض', email: 'nurse@ip.test', password: 'Passw0rd!x', role: 'nurse', isVerified: true, isActive: true });
  const docUser = await User.create({ name: 'طبيب', email: 'doc@ip.test', password: 'Passw0rd!x', role: 'doctor', isVerified: true, isActive: true });
  const recUser = await User.create({ name: 'استقبال', email: 'rec@ip.test', password: 'Passw0rd!x', role: 'receptionist', isVerified: true, isActive: true });
  const accUser = await User.create({ name: 'محاسب', email: 'acc@ip.test', password: 'Passw0rd!x', role: 'accountant', isVerified: true, isActive: true });

  adminActor = { id: String(adminUser._id), role: 'hospital_admin', permissions: Object.values(P) };
  nurseActor = { id: String(nurseUser._id), role: 'nurse', permissions: [P.VIEW, P.BED_VIEW, P.CLIN_VIEW, P.VITALS, P.NURSE_ASSIGN, P.MED, P.REQ, P.TR_REQ] };
  doctorActor = { id: String(docUser._id), role: 'doctor', permissions: [P.VIEW, P.BED_VIEW, P.CLIN_VIEW, P.CLIN_WRITE, P.SUMMARY, P.DOC_ASSIGN, P.DISCHARGE, P.TR_REQ] };
  receptionActor = { id: String(recUser._id), role: 'receptionist', permissions: [P.VIEW, P.BED_VIEW, P.REQ, P.TR_REQ] };
  financeActor = { id: String(accUser._id), role: 'accountant', permissions: [P.BILLING, P.ANALYTICS] };

  const branch = await Branch.create({ name: 'الفرع الرئيسي', code: 'MAIN', isActive: true });
  branchId = String(branch._id);

  const ward = await wardSvc.createWard(fakeReq, adminActor, { wardCode: 'GEN', name: 'الجناح العام', branch: branchId, wardType: 'general', floor: 1 });
  wardId = String(ward._id);

  const room = await wardSvc.createRoom(fakeReq, adminActor, { roomNumber: 'R1', ward: wardId, capacity: 2, roomType: 'double' });
  roomId = String(room._id);
  const room2 = await wardSvc.createRoom(fakeReq, adminActor, { roomNumber: 'R2', ward: wardId, capacity: 2, roomType: 'double' });
  room2Id = String(room2._id);

  const bedA = await wardSvc.createBed(fakeReq, adminActor, { bedNumber: 'B1', room: roomId });
  bedAId = String(bedA._id);
  const bedB = await wardSvc.createBed(fakeReq, adminActor, { bedNumber: 'B2', room: roomId });
  bedBId = String(bedB._id);
  const bedC = await wardSvc.createBed(fakeReq, adminActor, { bedNumber: 'B3', room: room2Id });
  bedCId = String(bedC._id);

  const patientUserA = await User.create({ name: 'مريض أ', email: 'pa@ip.test', password: 'Passw0rd!x', role: 'patient', isVerified: true, isActive: true });
  const patientUserB = await User.create({ name: 'مريض ب', email: 'pb@ip.test', password: 'Passw0rd!x', role: 'patient', isVerified: true, isActive: true });
  const patientUserC = await User.create({ name: 'مريض ج', email: 'pc@ip.test', password: 'Passw0rd!x', role: 'patient', isVerified: true, isActive: true });
  const pA = await Patient.create({ user: patientUserA._id, mrn: 'MRN-A', source: 'system', gender: 'ذكر' });
  const pB = await Patient.create({ user: patientUserB._id, mrn: 'MRN-B', source: 'system', gender: 'أنثى' });
  const pC = await Patient.create({ user: patientUserC._id, mrn: 'MRN-C', source: 'system', gender: 'ذكر' });
  patientAId = String(pA._id);
  patientBId = String(pB._id);
  patientCId = String(pC._id);

  const doc = await Doctor.create({ user: docUser._id, specialty: 'باطنية', gender: 'male', qualifications: [], certifications: [], experience: 5, bio: '', clinicLocation: '', consultationFee: 100, slotDuration: 30, employmentStatus: 'active', isApproved: true, rating: 0, totalReviews: 0, totalPatients: 0, totalAppointments: 0, totalEarnings: 0, branch: branchId });
  doctorId = String(doc._id);

  const doc2User = await User.create({ name: 'طبيب استشاري', email: 'doc2@ip.test', password: 'Passw0rd!x', role: 'doctor', isVerified: true, isActive: true });
  const doc2 = await Doctor.create({ user: doc2User._id, specialty: 'استشاري', gender: 'male', qualifications: [], certifications: [], experience: 10, bio: '', clinicLocation: '', consultationFee: 200, slotDuration: 30, employmentStatus: 'active', isApproved: true, rating: 0, totalReviews: 0, totalPatients: 0, totalAppointments: 0, totalEarnings: 0, branch: branchId });
  doctor2Id = String(doc2._id);

  const nurseEmp = await Employee.create({ user: nurseUser._id, employeeCode: 'IP-NURSE', name: 'ممرض', employmentStatus: 'active', createdBy: adminUser._id, branch: branchId });
  nurseEmpId = String(nurseEmp._id);

  const med = await Medication.create({ code: 'MED-1', genericName: 'باراسيتامول', dosageForm: 'tablet', route: 'oral', active: true, requiresPrescription: true, controlled: false });
  medId = String(med._id);
});

afterAll(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

describe('Ward / Room / Bed catalogue', () => {
  it('creates a ward', async () => {
    const w = await wardSvc.createWard(fakeReq, adminActor, { wardCode: 'SUR', name: 'الجناح الجراحي', branch: branchId, wardType: 'surgical' });
    expect(String(w.branch)).toBe(branchId);
    expect(w.wardCode).toBe('SUR');
  });

  it('rejects duplicate ward code in same branch', async () => {
    const code = await errCode(wardSvc.createWard(fakeReq, adminActor, { wardCode: 'GEN', name: 'مكرر', branch: branchId }));
    expect(code).toBe('WARD_CODE_EXISTS');
  });

  it('rejects ward in non-existent branch', async () => {
    const code = await errCode(wardSvc.createWard(fakeReq, adminActor, { wardCode: 'X', name: 'X', branch: '5'.repeat(24) }));
    expect(code).toBe('BRANCH_NOT_FOUND');
  });

  it('rejects ward with invalid department id', async () => {
    const code = await errCode(wardSvc.createWard(fakeReq, adminActor, { wardCode: 'Y', name: 'Y', branch: branchId, department: 'abc' }));
    expect(code).toBe('INVALID_DEPARTMENT');
  });

  it('blocks deactivating a ward with active rooms', async () => {
    const code = await errCode(wardSvc.setWardActive(fakeReq, adminActor, wardId, false));
    expect(code).toBe('WARD_HAS_ACTIVE_ROOMS');
  });

  it('lists wards with stats', async () => {
    const { items, pagination } = await wardSvc.listWards({}, { branch: branchId });
    const w = items.find((x) => String(x._id) === wardId) as Record<string, unknown>;
    expect((w.stats as Record<string, number>).roomCount).toBeGreaterThanOrEqual(2);
    expect(pagination.total).toBeGreaterThanOrEqual(1);
  });

  it('creates a room and inherits ward branch', async () => {
    const r = await wardSvc.createRoom(fakeReq, adminActor, { roomNumber: 'R9', ward: wardId, capacity: 1 });
    expect(String(r.branch)).toBe(branchId);
  });

  it('rejects room with out-of-range capacity', async () => {
    const code = await errCode(wardSvc.createRoom(fakeReq, adminActor, { roomNumber: 'R0', ward: wardId, capacity: 0 }));
    expect(code).toBe('ROOM_CAPACITY_OUT_OF_RANGE');
  });

  it('rejects duplicate room number in ward', async () => {
    const code = await errCode(wardSvc.createRoom(fakeReq, adminActor, { roomNumber: 'R1', ward: wardId, capacity: 1 }));
    expect(code).toBe('ROOM_NUMBER_EXISTS');
  });

  it('rejects reducing capacity below active beds', async () => {
    const code = await errCode(wardSvc.updateRoom(fakeReq, adminActor, roomId, { capacity: 1 }));
    expect(code).toBe('ROOM_CAPACITY_TOO_LOW');
  });

  it('creates a bed and inherits ward/branch', async () => {
    const broom = await wardSvc.createRoom(fakeReq, adminActor, { roomNumber: `BR${Date.now()}`, ward: wardId, capacity: 1 });
    const b = await wardSvc.createBed(fakeReq, adminActor, { bedNumber: 'BZ', room: String(broom._id) });
    expect(String(b.branch)).toBe(branchId);
    expect(String(b.ward)).toBe(wardId);
  });

  it('rejects bed when room capacity exceeded', async () => {
    const broom = await wardSvc.createRoom(fakeReq, adminActor, { roomNumber: `BRX${Date.now()}`, ward: wardId, capacity: 1 });
    await wardSvc.createBed(fakeReq, adminActor, { bedNumber: 'BXA', room: String(broom._id) });
    const code = await errCode(wardSvc.createBed(fakeReq, adminActor, { bedNumber: 'BXB', room: String(broom._id) }));
    expect(code).toBe('ROOM_CAPACITY_EXCEEDED');
  });

  it('rejects duplicate bed number in room', async () => {
    const code = await errCode(wardSvc.createBed(fakeReq, adminActor, { bedNumber: 'B1', room: roomId }));
    expect(code).toBe('BED_NUMBER_EXISTS');
  });

  it('sets a bed to maintenance', async () => {
    const b = await wardSvc.setBedStatus(fakeReq, adminActor, bedCId, 'maintenance', 'تسريب');
    expect(b!.status).toBe('maintenance');
    expect(b!.maintenanceReason).toBe('تسريب');
  });

  it('frees a maintained bed back to available', async () => {
    const b = await wardSvc.setBedStatus(fakeReq, adminActor, bedCId, 'available');
    expect(b!.status).toBe('available');
    expect(b!.maintenanceReason).toBeNull();
  });

  it('blocks status change on a bed with active admission', async () => {
    // admit patient A to bedA first (needed for this + later tests)
    const adm = await admSvc.admitPatient(fakeReq, adminActor, { patient: patientAId, branch: branchId, bed: bedAId, admissionReason: 'حمى' });
    expect(adm.status).toBe('admitted');
    const code = await errCode(wardSvc.setBedStatus(fakeReq, adminActor, bedAId, 'maintenance', 'x'));
    expect(code).toBe('BED_HAS_ACTIVE_ADMISSION');
  });

  it('bed availability board reflects occupancy', async () => {
    const board = await wardSvc.bedAvailabilityBoard({ branch: branchId });
    const gen = board.find((w) => String(w.id) === wardId) as Record<string, unknown>;
    expect((gen.stats as Record<string, number>).occupiedBeds).toBeGreaterThanOrEqual(1);
  });
});

describe('Admission requests', () => {
  let requestId = '';

  it('creates an admission request', async () => {
    const r = await admSvc.createAdmissionRequest(fakeReq, receptionActor, { patient: patientBId, branch: branchId, requestedWard: wardId, reason: 'مراقبة', priority: 'urgent' });
    expect(r.status).toBe('requested');
    expect(r.requestNumber).toMatch(/^ARQ-/);
    requestId = String(r._id);
  });

  it('rejects request for patient already admitted', async () => {
    const code = await errCode(admSvc.createAdmissionRequest(fakeReq, receptionActor, { patient: patientAId, branch: branchId, reason: 'x' }));
    expect(code).toBe('PATIENT_ALREADY_ADMITTED');
  });

  it('rejects request referencing mismatched ward branch', async () => {
    const otherBranch = await Branch.create({ name: 'فرع آخر', code: 'B2', isActive: true });
    const code = await errCode(admSvc.createAdmissionRequest(fakeReq, receptionActor, { patient: patientCId, branch: String(otherBranch._id), requestedWard: wardId, reason: 'x' }));
    expect(code).toBe('WARD_BRANCH_MISMATCH');
  });

  it('approves an admission request', async () => {
    const r = await admSvc.approveAdmissionRequest(fakeReq, adminActor, requestId);
    expect(r.status).toBe('approved');
  });

  it('cannot approve a non-pending request', async () => {
    const code = await errCode(admSvc.approveAdmissionRequest(fakeReq, adminActor, requestId));
    expect(code).toBe('REQUEST_NOT_PENDING');
  });

  it('rejects a request with a reason', async () => {
    const r = await admSvc.createAdmissionRequest(fakeReq, receptionActor, { patient: patientCId, branch: branchId, reason: 'فحص' });
    const rejected = await admSvc.rejectAdmissionRequest(fakeReq, adminActor, String(r._id), 'لا داعي');
    expect(rejected!.status).toBe('rejected');
  });

  it('cancels a pending request', async () => {
    const r = await admSvc.createAdmissionRequest(fakeReq, receptionActor, { patient: patientCId, branch: branchId, reason: 'إلغاء' });
    const cancelled = await admSvc.cancelAdmissionRequest(fakeReq, receptionActor, String(r._id));
    expect(cancelled!.status).toBe('cancelled');
  });
});

describe('Admission — atomic bed allocation', () => {
  it('admits patient B to bed B', async () => {
    const adm = await admSvc.admitPatient(fakeReq, adminActor, { patient: patientBId, branch: branchId, bed: bedBId, admissionReason: 'تهاب', admittingDoctor: doctorId, attendingDoctor: doctorId, admissionType: 'emergency' });
    expect(adm.activeFlag).toBe(true);
    const bed = await Bed.findById(bedBId).lean();
    expect(String(bed!.currentAdmission)).toBe(String(adm._id));
    expect(bed!.status).toBe('occupied');
  });

  it('rejects admitting on an unavailable bed', async () => {
    // bedA is occupied (holds patient A) -> its status is not available
    const code = await errCode(admSvc.admitPatient(fakeReq, adminActor, { patient: patientCId, branch: branchId, bed: bedAId, admissionReason: 'x' }));
    expect(code).toBe('BED_NOT_AVAILABLE');
  });

  it('rejects admitting a patient who is already active', async () => {
    const code = await errCode(admSvc.admitPatient(fakeReq, adminActor, { patient: patientAId, branch: branchId, bed: bedCId, admissionReason: 'x' }));
    expect(code).toBe('PATIENT_ALREADY_ADMITTED');
  });

  it('rejects admission without an approved request for non-admin', async () => {
    // receptionActor has REQ but not APPROVE -> must supply approved request
    const code = await errCode(admSvc.admitPatient(fakeReq, receptionActor, { patient: patientCId, branch: branchId, bed: bedCId, admissionReason: 'x' }));
    expect(code).toBe('ADMISSION_REQUEST_REQUIRED');
  });

  it('converts an approved request on admission', async () => {
    const r = await admSvc.createAdmissionRequest(fakeReq, receptionActor, { patient: patientCId, branch: branchId, reason: 'نزول' });
    await admSvc.approveAdmissionRequest(fakeReq, adminActor, String(r._id));
    await admSvc.admitPatient(fakeReq, adminActor, { patient: patientCId, branch: branchId, bed: bedCId, admissionRequest: String(r._id), admissionReason: 'نزول' });
    const ar = await AdmissionRequest.findById(r._id).lean();
    expect(ar!.status).toBe('converted');
    expect(ar!.convertedAdmission).toBeTruthy();
  });

  it('concurrent same-bed admits: exactly one wins', async () => {
    const [p1, p2, p3, p4, p5] = await Promise.all([1, 2, 3, 4, 5].map((i) =>
      User.create({ name: `مريض م${i}`, email: `m${i}@ip.test`, password: 'Passw0rd!x', role: 'patient', isVerified: true, isActive: true })
    ));
    const patientIds = await Promise.all([p1, p2, p3, p4, p5].map((u) =>
      Patient.create({ user: u._id, mrn: `MRN-C${u._id}`, source: 'system', gender: 'ذكر' })
    ));
    const freshRoom = await wardSvc.createRoom(fakeReq, adminActor, { roomNumber: `CC${Date.now()}`, ward: wardId, capacity: 5 });
    const freshBed = await wardSvc.createBed(fakeReq, adminActor, { bedNumber: `CB${Date.now()}`, room: String(freshRoom._id) });
    const results = await Promise.allSettled(
      patientIds.map((id) => admSvc.admitPatient(fakeReq, adminActor, { patient: String(id._id), branch: branchId, bed: String(freshBed._id), admissionReason: 'سباق' }))
    );
    const winners = results.filter((r) => r.status === 'fulfilled').length;
    expect(winners).toBe(1);
    const bedDoc = await Bed.findById(freshBed._id).lean();
    const activeCount = await InpatientAdmission.countDocuments({ bed: freshBed._id, activeFlag: true });
    expect(activeCount).toBe(1);
    expect(bedDoc!.currentAdmission).toBeTruthy();
  });

  it('concurrent same-patient admits: exactly one wins', async () => {
    const freshRoom = await wardSvc.createRoom(fakeReq, adminActor, { roomNumber: `CCP${Date.now()}`, ward: wardId, capacity: 3 });
    const [b1, b2, b3] = await Promise.all([
      wardSvc.createBed(fakeReq, adminActor, { bedNumber: `CB1${Date.now()}`, room: String(freshRoom._id) }),
      wardSvc.createBed(fakeReq, adminActor, { bedNumber: `CB2${Date.now()}`, room: String(freshRoom._id) }),
      wardSvc.createBed(fakeReq, adminActor, { bedNumber: `CB3${Date.now()}`, room: String(freshRoom._id) }),
    ]);
    const pat = await Patient.create({ user: (await User.create({ name: 'مريض سباق', email: `rs${Date.now()}@ip.test`, password: 'Passw0rd!x', role: 'patient', isVerified: true, isActive: true }))._id, mrn: `MRN-R${Date.now()}`, source: 'system', gender: 'ذكر' });
    const results = await Promise.allSettled(
      [b1, b2, b3].map((b) => admSvc.admitPatient(fakeReq, adminActor, { patient: String(pat._id), branch: branchId, bed: String(b._id), admissionReason: 'سباق' }))
    );
    const winners = results.filter((r) => r.status === 'fulfilled').length;
    expect(winners).toBe(1);
    const active = await InpatientAdmission.countDocuments({ patient: pat._id, activeFlag: true });
    expect(active).toBe(1);
  });

  it('lists and retrieves admissions (sanitized for clinical actor)', async () => {
    const { items } = await admSvc.listAdmissions({}, { branch: branchId });
    expect(items.length).toBeGreaterThanOrEqual(1);
    const adm = await admSvc.getAdmission(actorAll(financeActor), `${items[0]._id}`);
    const admByDoctor = await admSvc.getAdmission(actorAll(doctorActor), `${items[0]._id}`);
    expect((admByDoctor as Record<string, unknown>).financialClass).toBeUndefined();
  });

  it('cancel frees the bed and clears activeFlag', async () => {
    const { items } = await admSvc.listAdmissions({}, { status: 'admitted' });
    const target = items.find((a) => String((a as Record<string, unknown>).patient) !== '') as Record<string, unknown>;
    // use the patient C admission just created
    const admC = await InpatientAdmission.findOne({ patient: patientCId, activeFlag: true }).lean();
    await admSvc.cancelAdmission(fakeReq, adminActor, String(admC!._id), 'إلغاء');
    const after = await InpatientAdmission.findById(admC!._id).lean();
    expect(after!.status).toBe('cancelled');
    expect(after!.activeFlag).toBe(false);
    const bed = await Bed.findById(admC!.bed).lean();
    expect(bed!.currentAdmission).toBeFalsy();
  });

  it('on-leave / return transitions', async () => {
    await admSvc.setAdmissionOnLeave(fakeReq, adminActor, await activeId(patientBId));
    const onLeave = await InpatientAdmission.findOne({ patient: patientBId, activeFlag: true }).lean();
    expect(onLeave!.status).toBe('on_leave');
    await admSvc.returnAdmissionFromLeave(fakeReq, adminActor, String(onLeave!._id));
    const back = await InpatientAdmission.findOne({ patient: patientBId, activeFlag: true }).lean();
    expect(back!.status).toBe('admitted');
  });

  it('assigns attending doctor + consulting doctor', async () => {
    const adm = await activeAdmission(patientBId);
    await admSvc.assignAttendingDoctor(fakeReq, doctorActor, String(adm._id), doctorId);
    const updated = await admSvc.addConsultingDoctor(fakeReq, doctorActor, String(adm._id), doctor2Id);
    expect((updated!.consultingDoctors ?? []).map(String)).toContain(doctor2Id);
  });

  it('prevents duplicate consulting doctor', async () => {
    const adm = await activeAdmission(patientBId);
    await admSvc.assignAttendingDoctor(fakeReq, doctorActor, String(adm._id), doctorId);
    const code = await errCode(admSvc.addConsultingDoctor(fakeReq, doctorActor, String(adm._id), doctorId));
    expect(code).toBe('DOCTOR_ALREADY_ATTENDING');
  });

  it('assigns a primary nurse (ends previous primary)', async () => {
    const adm = await activeAdmission(patientBId);
    const a1 = await admSvc.assignNurse(fakeReq, nurseActor, String(adm._id), { employeeId: nurseEmpId, role: 'primary_nurse', shift: 'صباحي' });
    const a2 = await admSvc.assignNurse(fakeReq, nurseActor, String(adm._id), { employeeId: nurseEmpId, role: 'primary_nurse' });
    const ended = await NurseAssignment.findById(a1._id).lean();
    expect(ended!.status).toBe('ended');
    const active = await NurseAssignment.countDocuments({ admission: adm._id, role: 'primary_nurse', status: 'active' });
    expect(active).toBe(1);
    await admSvc.endNurseAssignment(fakeReq, nurseActor, String(a2._id));
  });
});

describe('Bed transfers', () => {
  let transferId = '';

  it('rejects transfer to same bed', async () => {
    const adm = await activeAdmission(patientBId);
    const code = await errCode(admSvc.requestTransfer(fakeReq, adminActor, { admission: String(adm._id), toBed: String(adm.bed), reason: 'x' }));
    expect(code).toBe('SAME_BED_TRANSFER');
  });

  it('rejects transfer to an occupied destination', async () => {
    const adm = await activeAdmission(patientBId);
    const code = await errCode(admSvc.requestTransfer(fakeReq, adminActor, { admission: String(adm._id), toBed: bedAId, reason: 'x' }));
    expect(code).toBe('TRANSFER_DESTINATION_UNAVAILABLE');
  });

  it('requests + approves + completes a transfer (atomic swap)', async () => {
    const adm = await activeAdmission(patientBId);
    const t = await admSvc.requestTransfer(fakeReq, adminActor, { admission: String(adm._id), toBed: bedCId, reason: 'نقل لغرفة خاصة' });
    transferId = String(t._id);
    await admSvc.approveTransfer(fakeReq, adminActor, transferId);
    const completed = await admSvc.completeTransfer(fakeReq, adminActor, transferId);
    expect(completed!.status).toBe('completed');
    const updatedAdm = await InpatientAdmission.findById(adm._id).lean();
    expect(String(updatedAdm!.bed)).toBe(bedCId);
    const fromBed = await Bed.findById(bedBId).lean();
    const toBed = await Bed.findById(bedCId).lean();
    expect(fromBed!.currentAdmission).toBeFalsy();
    expect(String(toBed!.currentAdmission)).toBe(String(adm._id));
  });

  it('transfers cannot be edited after completion', async () => {
    const code = await errCode(admSvc.approveTransfer(fakeReq, adminActor, transferId));
    expect(code).toBe('TRANSFER_NOT_PENDING');
  });

  it('concurrent transfers to same destination: only one completes', async () => {
    // prepare fresh room with one free bed
    const freshRoom = await wardSvc.createRoom(fakeReq, adminActor, { roomNumber: `TR${Date.now()}`, ward: wardId, capacity: 1 });
    const dest = await wardSvc.createBed(fakeReq, adminActor, { bedNumber: `TD${Date.now()}`, room: String(freshRoom._id) });
    // two active patients on two source beds
    const px = await Patient.create({ user: (await User.create({ name: 'نبيل', email: `xx${Date.now()}@ip.test`, password: 'Passw0rd!x', role: 'patient', isVerified: true, isActive: true }))._id, mrn: `MRN-X${Date.now()}`, source: 'system', gender: 'ذكر' });
    const py = await Patient.create({ user: (await User.create({ name: 'صديق', email: `yy${Date.now()}@ip.test`, password: 'Passw0rd!x', role: 'patient', isVerified: true, isActive: true }))._id, mrn: `MRN-Y${Date.now()}`, source: 'system', gender: 'ذكر' });
    const srcRoom = await wardSvc.createRoom(fakeReq, adminActor, { roomNumber: `SR${Date.now()}`, ward: wardId, capacity: 2 });
    const src1 = await wardSvc.createBed(fakeReq, adminActor, { bedNumber: `S1${Date.now()}`, room: String(srcRoom._id) });
    const src2 = await wardSvc.createBed(fakeReq, adminActor, { bedNumber: `S2${Date.now()}`, room: String(srcRoom._id) });
    const ax = await admSvc.admitPatient(fakeReq, adminActor, { patient: String(px._id), branch: branchId, bed: String(src1._id), admissionReason: 'x' });
    const ay = await admSvc.admitPatient(fakeReq, adminActor, { patient: String(py._id), branch: branchId, bed: String(src2._id), admissionReason: 'y' });
    const tx = await admSvc.requestTransfer(fakeReq, adminActor, { admission: String(ax._id), toBed: String(dest._id), reason: 'نقل' });
    const ty = await admSvc.requestTransfer(fakeReq, adminActor, { admission: String(ay._id), toBed: String(dest._id), reason: 'نقل' });
    await admSvc.approveTransfer(fakeReq, adminActor, String(tx._id));
    await admSvc.approveTransfer(fakeReq, adminActor, String(ty._id));
    const results = await Promise.allSettled([
      admSvc.completeTransfer(fakeReq, adminActor, String(tx._id)),
      admSvc.completeTransfer(fakeReq, adminActor, String(ty._id)),
    ]);
    const completed = results.filter((r) => r.status === 'fulfilled').length;
    expect(completed).toBe(1);
    const occupants = await InpatientAdmission.countDocuments({ bed: dest._id, activeFlag: true });
    expect(occupants).toBe(1);
  });
});

describe('Clinical charting', () => {
  it('creates and finalizes an encounter', async () => {
    const adm = await activeAdmission(patientBId);
    const e = await clinSvc.createEncounter(fakeReq, doctorActor, { admission: String(adm._id), encounterType: 'round', assessment: 'مستقر' });
    expect(e.encounterNumber).toMatch(/^ENC-/);
    await clinSvc.finalizeEncounter(fakeReq, doctorActor, String(e._id));
    const fin = await InpatientEncounter.findById(e._id).lean();
    expect(fin!.status).toBe('finalized');
  });

  it('cannot edit a finalized encounter', async () => {
    const adm = await activeAdmission(patientBId);
    const e = await clinSvc.createEncounter(fakeReq, doctorActor, { admission: String(adm._id), assessment: 'a' });
    await clinSvc.finalizeEncounter(fakeReq, doctorActor, String(e._id));
    const code = await errCode(clinSvc.updateEncounter(fakeReq, doctorActor, String(e._id), { assessment: 'b' }));
    expect(code).toBe('ENCOUNTER_FINALIZED');
  });

  it('creates progress note and finalizes (immutable after)', async () => {
    const adm = await activeAdmission(patientBId);
    const n = await clinSvc.createProgressNote(fakeReq, doctorActor, { admission: String(adm._id), subjective: 'تحسن', plan: 'استمرار' });
    await clinSvc.finalizeProgressNote(fakeReq, doctorActor, String(n._id));
    const code = await errCode(clinSvc.updateProgressNote(fakeReq, doctorActor, String(n._id), { plan: 'x' }));
    expect(code).toBe('CLINICAL_NOTE_FINALIZED');
  });

  it('amends a finalized progress note', async () => {
    const adm = await activeAdmission(patientBId);
    const n = await clinSvc.createProgressNote(fakeReq, doctorActor, { admission: String(adm._id), subjective: 'original' });
    await clinSvc.finalizeProgressNote(fakeReq, doctorActor, String(n._id));
    const amended = await clinSvc.amendProgressNote(fakeReq, doctorActor, String(n._id), 'تصحيح');
    expect(amended!.amendments!.length).toBe(1);
  });

  it('records vitals within physiological range', async () => {
    const adm = await activeAdmission(patientBId);
    const v = await clinSvc.recordVital(fakeReq, nurseActor, { admission: String(adm._id), temperature: 37.2, heartRate: 72, bloodPressureSystolic: 120, bloodPressureDiastolic: 80 });
    expect(String(v.admission)).toBe(String(adm._id));
  });

  it('rejects vitals with out-of-range value', async () => {
    const adm = await activeAdmission(patientBId);
    const code = await errCode(clinSvc.recordVital(fakeReq, nurseActor, { admission: String(adm._id), heartRate: 900 }));
    expect(code).toBe('INVALID_VITAL_SIGN');
  });

  it('rejects vitals with no value at all', async () => {
    const adm = await activeAdmission(patientBId);
    const code = await errCode(clinSvc.recordVital(fakeReq, nurseActor, { admission: String(adm._id) }));
    expect(code).toBe('NO_VITAL_VALUE');
  });

  it('returns latest vitals', async () => {
    const latest = await clinSvc.latestVitals({ patient: patientBId });
    expect(latest).not.toBeNull();
  });

  it('schedules + administers a medication', async () => {
    const adm = await activeAdmission(patientBId);
    const m = await clinSvc.scheduleMedication(fakeReq, nurseActor, { admission: String(adm._id), medication: medId, dose: '500mg', route: 'PO', scheduledAt: new Date().toISOString() });
    const adm2 = await clinSvc.administerMedication(fakeReq, nurseActor, String(m._id));
    expect(adm2!.status).toBe('administered');
    expect(adm2!.administeredBy).toBeTruthy();
  });

  it('duplicate scheduled dose is rejected (idempotency)', async () => {
    const adm = await activeAdmission(patientBId);
    const ts = new Date().toISOString();
    const results = await Promise.allSettled([
      clinSvc.scheduleMedication(fakeReq, nurseActor, { admission: String(adm._id), medication: medId, dose: '250mg', scheduledAt: ts }),
      clinSvc.scheduleMedication(fakeReq, nurseActor, { admission: String(adm._id), medication: medId, dose: '250mg', scheduledAt: ts }),
    ]);
    const fulfilled = results.filter((r) => r.status === 'fulfilled').length;
    expect(fulfilled).toBe(1);
  });

  it('administering a non-scheduled dose is rejected', async () => {
    const adm = await activeAdmission(patientBId);
    const m = await clinSvc.scheduleMedication(fakeReq, nurseActor, { admission: String(adm._id), medication: medId, dose: '1g' });
    await clinSvc.administerMedication(fakeReq, nurseActor, String(m._id));
    const code = await errCode(clinSvc.administerMedication(fakeReq, nurseActor, String(m._id)));
    expect(code).toBe('MEDICATION_ALREADY_ADMINISTERED');
  });
});

describe('Discharge', () => {
  it('discharge is blocked without signed summary (requirements not met)', async () => {
    const adm = await activeAdmission(patientBId);
    const code = await errCode(disSvc.processDischarge(fakeReq, doctorActor, String(adm._id), { disposition: 'home' }));
    expect(code).toBe('DISCHARGE_REQUIREMENTS_NOT_MET');
  });

  it('creates + signs + amends discharge summary', async () => {
    const adm = await activeAdmission(patientBId);
    const s = await disSvc.createDischargeSummary(fakeReq, doctorActor, { admission: String(adm._id), dischargeDisposition: 'home', dischargeDiagnosis: 'تعافى', doctor: doctorId });
    expect(s.summaryNumber).toMatch(/^DSUM-/);
    await disSvc.signDischargeSummary(fakeReq, doctorActor, String(s._id));
    const sig = await DischargeSummary.findById(s._id).lean();
    expect(sig!.status).toBe('signed');
    const amended = await disSvc.amendDischargeSummary(fakeReq, doctorActor, String(s._id), 'توضيح');
    expect(amended!.amendments!.length).toBe(1);
  });

  it('cannot edit a signed summary', async () => {
    const pat = await Patient.create({ user: (await User.create({ name: 'سيرة', email: `s${Date.now()}@ip.test`, password: 'Passw0rd!x', role: 'patient', isVerified: true, isActive: true }))._id, mrn: `MRN-S${Date.now()}`, source: 'system', gender: 'ذكر' });
    const freshRoom = await wardSvc.createRoom(fakeReq, adminActor, { roomNumber: `SR${Date.now()}`, ward: wardId, capacity: 1 });
    const freshBed = await wardSvc.createBed(fakeReq, adminActor, { bedNumber: `SB${Date.now()}`, room: String(freshRoom._id) });
    const adm = await admSvc.admitPatient(fakeReq, adminActor, { patient: String(pat._id), branch: branchId, bed: String(freshBed._id), admissionReason: 'x' });
    const s = await disSvc.createDischargeSummary(fakeReq, doctorActor, { admission: String(adm._id), dischargeDisposition: 'home' });
    await disSvc.signDischargeSummary(fakeReq, doctorActor, String(s._id));
    const code = await errCode(disSvc.updateDischargeSummary(fakeReq, doctorActor, String(s._id), { hospitalCourse: 'x' }));
    expect(code).toBe('SUMMARY_SIGNED');
  });

  it('discharge respects a not_ready plan', async () => {
    // new patient admission with a plan set to not_ready
    const pat = await Patient.create({ user: (await User.create({ name: 'قمر', email: `q${Date.now()}@ip.test`, password: 'Passw0rd!x', role: 'patient', isVerified: true, isActive: true }))._id, mrn: `MRN-Q${Date.now()}`, source: 'system', gender: 'ذكر' });
    const freshRoom = await wardSvc.createRoom(fakeReq, adminActor, { roomNumber: `QR${Date.now()}`, ward: wardId, capacity: 1 });
    const freshBed = await wardSvc.createBed(fakeReq, adminActor, { bedNumber: `QB${Date.now()}`, room: String(freshRoom._id) });
    const adm = await admSvc.admitPatient(fakeReq, adminActor, { patient: String(pat._id), branch: branchId, bed: String(freshBed._id), admissionReason: 'z' });
    await disSvc.upsertDischargePlan(fakeReq, doctorActor, String(adm._id), { dischargeReadiness: 'not_ready' });
    const s = await disSvc.createDischargeSummary(fakeReq, doctorActor, { admission: String(adm._id), dischargeDisposition: 'home' });
    await disSvc.signDischargeSummary(fakeReq, doctorActor, String(s._id));
    const code = await errCode(disSvc.processDischarge(fakeReq, doctorActor, String(adm._id), { disposition: 'home' }));
    expect(code).toBe('DISCHARGE_REQUIREMENTS_NOT_MET');
  });

  it('completes discharge: frees bed + sets LOS + disposition', async () => {
    const pat = await Patient.create({ user: (await User.create({ name: 'ج2', email: `j2${Date.now()}@ip.test`, password: 'Passw0rd!x', role: 'patient', isVerified: true, isActive: true }))._id, mrn: `MRN-J2${Date.now()}`, source: 'system', gender: 'ذكر' });
    const freshRoom = await wardSvc.createRoom(fakeReq, adminActor, { roomNumber: `DR${Date.now()}`, ward: wardId, capacity: 1 });
    const freshBed = await wardSvc.createBed(fakeReq, adminActor, { bedNumber: `DB${Date.now()}`, room: String(freshRoom._id) });
    const adm = await admSvc.admitPatient(fakeReq, adminActor, { patient: String(pat._id), branch: branchId, bed: String(freshBed._id), admissionReason: 'نزلة' });
    await disSvc.upsertDischargePlan(fakeReq, doctorActor, String(adm._id), { dischargeReadiness: 'ready' });
    const s = await disSvc.createDischargeSummary(fakeReq, doctorActor, { admission: String(adm._id), dischargeDisposition: 'home' });
    await disSvc.signDischargeSummary(fakeReq, doctorActor, String(s._id));
    const discharged = (await disSvc.processDischarge(fakeReq, doctorActor, String(adm._id), { disposition: 'home' })) as unknown as Record<string, unknown>;
    expect(discharged!.status).toBe('discharged');
    expect(discharged!.activeFlag).toBe(false);
    expect(discharged!.dischargeDisposition).toBe('home');
    expect(typeof discharged!.lengthOfStayDays).toBe('number');
    const bed = await Bed.findById(freshBed._id).lean();
    expect(bed!.currentAdmission).toBeFalsy();
  });
});

describe('Analytics', () => {
  it('occupancy analytics returns totals with a real rate', async () => {
    const r = await anSvc.occupancyAnalytics({ branch: branchId });
    expect(r.totals.totalBeds).toBeGreaterThan(0);
    expect(r.totals.occupancyRate).not.toBeNull();
  });

  it('admission trends count admissions', async () => {
    const r = await anSvc.admissionTrendAnalytics({ branch: branchId });
    expect(r.total).toBeGreaterThan(0);
    expect(Array.isArray(r.days)).toBe(true);
  });

  it('discharge trends return LOS + disposition mix', async () => {
    const r = await anSvc.dischargeTrendAnalytics({ branch: branchId });
    expect(r.total).toBeGreaterThanOrEqual(1);
    expect(r.byDisposition).toHaveProperty('home');
    expect(r.avgLengthOfStayDays === null || typeof r.avgLengthOfStayDays === 'number').toBe(true);
  });

  it('census counts active admissions', async () => {
    const r = await anSvc.inpatientDashboard({ branch: branchId });
    expect(r.census.totalActiveAdmissions).toBeGreaterThan(0);
  });

  it('empty branch returns zero-safe analytics (no NaN)', async () => {
    const emptyBranch = await Branch.create({ name: 'فارغ', code: 'EM', isActive: true });
    const r = await anSvc.occupancyAnalytics({ branch: String(emptyBranch._id) });
    expect(Number.isNaN(r.totals.occupancyRate as number)).toBe(false);
  });
});

/* ---------- helpers ---------- */
function actorAll(a: { id: string; role: string; permissions: string[] }) {
  return a;
}
async function activeAdmission(patientId: string) {
  const a = await InpatientAdmission.findOne({ patient: patientId, activeFlag: true }).lean();
  if (!a) throw new Error('no active admission');
  const ba = await Bed.findById(a.bed).lean();
  if (ba) await Bed.updateOne({ _id: ba._id }, { $set: { currentAdmission: a._id, status: 'occupied' } });
  return a;
}
async function activeId(patientId: string) {
  const a = await InpatientAdmission.findOne({ patient: patientId, activeFlag: true }).lean();
  if (!a) throw new Error('no active admission');
  return String(a._id);
}
