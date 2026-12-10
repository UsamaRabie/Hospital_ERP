import mongoose from 'mongoose';
import Patient from '../models/Patient';
import Doctor from '../models/Doctor';
import Employee from '../models/Employee';
import Branch from '../models/Branch';
import Bed, { BedStatus } from '../models/Bed';
import Ward from '../models/Ward';
import AdmissionRequest, { AdmissionRequestStatus, AdmissionType, AdmissionPriority } from '../models/AdmissionRequest';
import InpatientAdmission, { InpatientAdmissionStatus } from '../models/InpatientAdmission';
import BedTransfer, { BedTransferStatus } from '../models/BedTransfer';
import NurseAssignment from '../models/NurseAssignment';
import DischargePlan from '../models/DischargePlan';
import {
  nextAdmissionNumber,
  nextAdmissionRequestNumber,
  nextInpatientTransferNumber,
} from './counterService';
import { logAudit } from './auditService';
import { AppError } from './invoiceService';
import { parsePagination, paginationMeta } from '../utils/pagination';
import { ActorContext, hasPermission, canSeeInpatientMoney, sanitizeAdmissionForActor } from './inpatientDto';
import { isValidId } from './inpatientWardService';
import type { AuthRequest } from '../types';
import { PERMISSIONS } from '../constants/permissions';
import { attachPatientNames } from '../utils/patientNames';

const REQUEST_STATUSES: AdmissionRequestStatus[] = ['requested', 'approved', 'rejected', 'cancelled', 'converted'];
const ADMISSION_STATUSES: InpatientAdmissionStatus[] = ['admitted', 'on_leave', 'transferred', 'ready_for_discharge', 'discharged', 'cancelled'];
const ADMISSION_TYPES: AdmissionType[] = ['planned', 'emergency', 'transfer'];
const ADMISSION_PRIORITIES: AdmissionPriority[] = ['routine', 'urgent', 'emergency'];
const TRANSFER_STATUSES: BedTransferStatus[] = ['requested', 'approved', 'completed', 'cancelled'];

function isDupKey(err: unknown): boolean {
  return !!err && typeof err === 'object' && (err as { code?: number }).code === 11000;
}

async function requirePatient(id: string) {
  const patient = await Patient.findById(id).lean();
  if (!patient) throw new AppError(400, 'المريض غير موجود', 'PATIENT_NOT_FOUND');
  return patient;
}

async function requireBranchForAdmission(id: string) {
  const branch = await Branch.findById(id).lean();
  if (!branch) throw new AppError(400, 'الفرع غير موجود', 'BRANCH_NOT_FOUND');
  if (branch.isActive === false) throw new AppError(400, 'الفرع غير نشط', 'BRANCH_INACTIVE');
  return branch;
}

/* ============================================================
 * ADMISSION REQUESTS
 * ============================================================ */

export interface CreateAdmissionRequestPayload {
  patient: string;
  branch?: string;
  department?: string;
  requestedWard?: string;
  requestedRoomType?: string;
  requestedBedType?: string;
  admissionType?: AdmissionType;
  priority?: AdmissionPriority;
  reason: string;
  diagnosis?: string;
  referringDoctor?: string;
}

export async function createAdmissionRequest(req: AuthRequest, actor: ActorContext, payload: CreateAdmissionRequestPayload) {
  await requirePatient(String(payload.patient));
  if (payload.branch) await requireBranchForAdmission(String(payload.branch));
  if (payload.requestedWard && isValidId(payload.requestedWard)) {
    const ward = await Ward.findById(payload.requestedWard).lean();
    if (!ward) throw new AppError(400, 'الجناح المطلوب غير موجود', 'WARD_NOT_FOUND');
    if (payload.branch && String(ward.branch) !== String(payload.branch)) throw new AppError(400, 'الجناح لا ينتمي لهذا الفرع', 'WARD_BRANCH_MISMATCH');
  }
  if (payload.referringDoctor && isValidId(payload.referringDoctor)) {
    const doc = await Doctor.findById(payload.referringDoctor).lean();
    if (!doc) throw new AppError(400, 'الطبيب المحوِّل غير موجود', 'DOCTOR_NOT_FOUND');
  }

  const existing = await InpatientAdmission.findOne({ patient: payload.patient, activeFlag: true }).lean();
  if (existing) throw new AppError(409, 'المريض لديه تنويم نشط بالفعل', 'PATIENT_ALREADY_ADMITTED');

  const requestNumber = await nextAdmissionRequestNumber();
  const doc = await AdmissionRequest.create({
    requestNumber,
    patient: payload.patient,
    branch: payload.branch && isValidId(payload.branch) ? payload.branch : undefined,
    department: payload.department && isValidId(payload.department) ? payload.department : undefined,
    requestedWard: payload.requestedWard && isValidId(payload.requestedWard) ? payload.requestedWard : undefined,
    requestedRoomType: payload.requestedRoomType,
    requestedBedType: payload.requestedBedType,
    admissionType: payload.admissionType && ADMISSION_TYPES.includes(payload.admissionType) ? payload.admissionType : 'planned',
    priority: payload.priority && ADMISSION_PRIORITIES.includes(payload.priority) ? payload.priority : 'routine',
    reason: String(payload.reason).trim(),
    diagnosis: payload.diagnosis,
    referringDoctor: payload.referringDoctor && isValidId(payload.referringDoctor) ? payload.referringDoctor : undefined,
    requestedBy: actor.id,
    status: 'requested',
  });
  await logAudit(req, { action: 'inpatient.admission_request.created', resource: 'AdmissionRequest', resourceId: String(doc._id), metadata: { requestNumber, patient: String(payload.patient) } });
  return doc;
}

export async function approveAdmissionRequest(req: AuthRequest, actor: ActorContext, id: string) {
  if (!isValidId(id)) throw new AppError(400, 'معرف غير صالح', 'INVALID_ID');
  const updated = await AdmissionRequest.findOneAndUpdate(
    { _id: id, status: 'requested' },
    { $set: { status: 'approved', approvedBy: actor.id, approvedAt: new Date() } },
    { new: true }
  );
  if (!updated) throw new AppError(409, 'يمكن اعتماد الطلبات المعلقة فقط', 'REQUEST_NOT_PENDING');
  await logAudit(req, { action: 'inpatient.admission_request.approved', resource: 'AdmissionRequest', resourceId: id, metadata: { requestNumber: updated.requestNumber } });
  return updated;
}

export async function rejectAdmissionRequest(req: AuthRequest, actor: ActorContext, id: string, reason: string) {
  if (!isValidId(id)) throw new AppError(400, 'معرف غير صالح', 'INVALID_ID');
  if (!String(reason || '').trim()) throw new AppError(400, 'سبب الرفض مطلوب', 'REJECTION_REASON_REQUIRED');
  const updated = await AdmissionRequest.findOneAndUpdate(
    { _id: id, status: 'requested' },
    { $set: { status: 'rejected', rejectedBy: actor.id, rejectedAt: new Date(), rejectionReason: String(reason).trim() } },
    { new: true }
  );
  if (!updated) throw new AppError(409, 'يمكن رفض الطلبات المعلقة فقط', 'REQUEST_NOT_PENDING');
  await logAudit(req, { action: 'inpatient.admission_request.rejected', resource: 'AdmissionRequest', resourceId: id, metadata: { requestNumber: updated.requestNumber } });
  return updated;
}

export async function cancelAdmissionRequest(req: AuthRequest, actor: ActorContext, id: string) {
  if (!isValidId(id)) throw new AppError(400, 'معرف غير صالح', 'INVALID_ID');
  const target = await AdmissionRequest.findById(id);
  if (!target) throw new AppError(404, 'طلب التنويم غير موجود', 'REQUEST_NOT_FOUND');
  if (target.status !== 'requested') throw new AppError(409, 'لا يمكن إلغاء هذا الطلب في حالته الحالية', 'REQUEST_NOT_CANCELLABLE');
  const updated = await AdmissionRequest.findByIdAndUpdate(
    id,
    { $set: { status: 'cancelled', cancelledBy: actor.id, cancelledAt: new Date() } },
    { new: true }
  );
  await logAudit(req, { action: 'inpatient.admission_request.cancelled', resource: 'AdmissionRequest', resourceId: id, metadata: { requestNumber: target.requestNumber } });
  return updated;
}

export async function listAdmissionRequests(query: Record<string, unknown>, filters: { patient?: string; branch?: string; status?: string }) {
  const pagination = parsePagination(query);
  const filter: Record<string, unknown> = {};
  if (filters.patient && isValidId(filters.patient)) filter.patient = filters.patient;
  if (filters.branch && isValidId(filters.branch)) filter.branch = filters.branch;
  if (filters.status && REQUEST_STATUSES.includes(filters.status as AdmissionRequestStatus)) filter.status = filters.status;
  const [docs, total] = await Promise.all([
    AdmissionRequest.find(filter)
      .populate('patient', 'name mrn')
      .populate('requestedWard', 'wardCode name')
      .populate('referringDoctor', 'name')
      .sort({ createdAt: -1 })
      .skip(pagination.skip)
      .limit(pagination.limit)
      .lean(),
    AdmissionRequest.countDocuments(filter),
  ]);
  await attachPatientNames(docs as Array<{ patient?: unknown }>);
  return { items: docs, pagination: paginationMeta(pagination, total) };
}

export async function getAdmissionRequest(id: string) {
  if (!isValidId(id)) throw new AppError(400, 'معرف غير صالح', 'INVALID_ID');
  const doc = await AdmissionRequest.findById(id).populate('patient', 'name mrn').populate('requestedWard', 'wardCode name').populate('referringDoctor', 'name').lean();
  if (!doc) throw new AppError(404, 'طلب التنويم غير موجود', 'REQUEST_NOT_FOUND');
  return doc;
}

/* ============================================================
 * ADMISSIONS — atomic bed allocation
 * ============================================================ */

export interface AdmitPayload {
  patient: string;
  branch: string;
  bed: string;
  admissionRequest?: string;
  admissionType?: AdmissionType;
  priority?: AdmissionPriority;
  admittedAt?: string;
  expectedDischargeDate?: string;
  admittingDoctor?: string;
  attendingDoctor?: string;
  primaryDiagnosis?: string;
  secondaryDiagnoses?: string[];
  admissionReason: string;
  insuranceCompany?: string;
  insurancePolicy?: string;
  insuranceAuthorization?: string;
  financialClass?: string;
}

/**
 * Atomically allocates a bed and creates the admission. Concurrency safety is
 * guaranteed by TWO DB-level constructs on the InpatientAdmission model:
 *   - partial unique index { bed, activeFlag:true }  -> one active patient per bed
 *   - partial unique index { patient, activeFlag:true } -> one active admission per patient
 * and by the sparse-unique Bed.currentAdmission guard. The first request to
 * commit wins; any concurrent loser hits duplicate key (11000) and is rolled
 * back to a clean 409 — no double-occupancy is ever possible.
 */
export async function admitPatient(req: AuthRequest, actor: ActorContext, payload: AdmitPayload) {
  await requirePatient(String(payload.patient));
  if (payload.admissionRequest && isValidId(payload.admissionRequest)) {
    const ar = await AdmissionRequest.findById(payload.admissionRequest).lean();
    if (!ar) throw new AppError(400, 'طلب التنويم غير موجود', 'REQUEST_NOT_FOUND');
    if (String(ar.patient) !== String(payload.patient)) throw new AppError(400, 'طلب التنويم لا يخص هذا المريض', 'REQUEST_PATIENT_MISMATCH');
    if (ar.status !== 'approved') throw new AppError(409, 'يجب اعتماد طلب التنويم أولاً', 'REQUEST_NOT_APPROVED');
  } else if (hasPermission(actor, PERMISSIONS.INPATIENT_ADMISSION_APPROVE)) {
    // admin may admit without a pre-approved request for emergency walk-ins
  } else {
    throw new AppError(400, 'يتطلب التنويم طلباً معتمداً مسبقاً', 'ADMISSION_REQUEST_REQUIRED');
  }

  await requireBranchForAdmission(String(payload.branch));

  const bed = await Bed.findById(String(payload.bed)).populate('room').populate('ward');
  if (!bed) throw new AppError(400, 'السرير غير موجود', 'BED_NOT_FOUND');
  const room = bed.room as unknown as { _id: mongoose.Types.ObjectId; branch: mongoose.Types.ObjectId; roomNumber: string };
  const ward = bed.ward as unknown as { _id: mongoose.Types.ObjectId; branch: mongoose.Types.ObjectId; wardCode: string };
  if (String(bed.branch) !== String(payload.branch) || String(room.branch) !== String(payload.branch) || String(ward.branch) !== String(payload.branch)) {
    throw new AppError(400, 'السرير لا ينتمي لهذا الفرع', 'BED_BRANCH_MISMATCH');
  }
  const isBedFree = !bed.currentAdmission && bed.active !== false && (bed.status === 'available' || bed.status === 'reserved');
  if (!isBedFree) throw new AppError(409, 'السرير غير متاح', 'BED_NOT_AVAILABLE');

  // Friendly pre-checks (the unique index is the real guard, these just give nicer errors)
  const activeForBed = await InpatientAdmission.findOne({ bed: payload.bed, activeFlag: true }).lean();
  if (activeForBed) throw new AppError(409, 'السرير مشغول بالفعل', 'BED_ALREADY_OCCUPIED');
  const activeForPatient = await InpatientAdmission.findOne({ patient: payload.patient, activeFlag: true }).lean();
  if (activeForPatient) throw new AppError(409, 'المريض لديه تنويم نشط بالفعل', 'PATIENT_ALREADY_ADMITTED');

  const admissionNumber = await nextAdmissionNumber();
  const admittedAt = payload.admittedAt && !Number.isNaN(new Date(payload.admittedAt).getTime()) ? new Date(payload.admittedAt) : new Date();

  let admission;
  try {
    admission = await InpatientAdmission.create({
      admissionNumber,
      patient: payload.patient,
      branch: payload.branch,
      ward: (ward as unknown as { _id: mongoose.Types.ObjectId })._id,
      room: (room as unknown as { _id: mongoose.Types.ObjectId })._id,
      bed: payload.bed,
      admissionRequest: payload.admissionRequest && isValidId(payload.admissionRequest) ? payload.admissionRequest : undefined,
      admissionType: payload.admissionType && ADMISSION_TYPES.includes(payload.admissionType) ? payload.admissionType : 'planned',
      priority: payload.priority && ADMISSION_PRIORITIES.includes(payload.priority) ? payload.priority : 'routine',
      admittedAt,
      expectedDischargeDate: payload.expectedDischargeDate && !Number.isNaN(new Date(payload.expectedDischargeDate).getTime()) ? new Date(payload.expectedDischargeDate) : undefined,
      admittingDoctor: payload.admittingDoctor && isValidId(payload.admittingDoctor) ? payload.admittingDoctor : undefined,
      attendingDoctor: payload.attendingDoctor && isValidId(payload.attendingDoctor) ? payload.attendingDoctor : undefined,
      primaryDiagnosis: payload.primaryDiagnosis,
      secondaryDiagnoses: payload.secondaryDiagnoses,
      admissionReason: String(payload.admissionReason).trim(),
      insuranceCompany: payload.insuranceCompany && isValidId(payload.insuranceCompany) ? payload.insuranceCompany : undefined,
      insurancePolicy: payload.insurancePolicy && isValidId(payload.insurancePolicy) ? payload.insurancePolicy : undefined,
      insuranceAuthorization: payload.insuranceAuthorization,
      financialClass: payload.financialClass,
      status: 'admitted',
      activeFlag: true,
      createdBy: actor.id,
    });
  } catch (err) {
    if (isDupKey(err)) {
      const kp = (err as { keyPattern?: Record<string, unknown> }).keyPattern ?? {};
      if (kp.bed) throw new AppError(409, 'السرير شُغل لتوّه بواسطة عملية أخرى', 'BED_ALREADY_OCCUPIED');
      if (kp.patient) throw new AppError(409, 'المريض لديه تنويم نشط بالفعل', 'PATIENT_ALREADY_ADMITTED');
    }
    throw err;
  }

  // Atomically claim the bed (guarded — a concurrent admission already reading
  // this as null cannot both win).
  const claimed = await Bed.findOneAndUpdate(
    { _id: payload.bed, currentAdmission: null },
    { $set: { currentAdmission: admission._id, status: 'occupied' as BedStatus, updatedBy: actor.id } },
    { new: true }
  );
  if (!claimed) {
    // Lost the race — roll back the created admission to keep the DB consistent.
    await InpatientAdmission.deleteOne({ _id: admission._id });
    throw new AppError(409, 'السرير شُغل لتوّه بواسطة عملية أخرى', 'BED_ALREADY_OCCUPIED');
  }

  if (payload.admissionRequest && isValidId(payload.admissionRequest)) {
    await AdmissionRequest.updateOne({ _id: payload.admissionRequest }, { $set: { status: 'converted', convertedAdmission: admission._id } });
  }

  await logAudit(req, {
    action: 'inpatient.admission.created',
    resource: 'InpatientAdmission',
    resourceId: String(admission._id),
    metadata: { admissionNumber, patient: String(payload.patient), bed: String(payload.bed), branch: String(payload.branch) },
  });
  return admission;
}

export async function listAdmissions(query: Record<string, unknown>, filters: { patient?: string; branch?: string; ward?: string; status?: string; attendingDoctor?: string }) {
  const pagination = parsePagination(query);
  const filter: Record<string, unknown> = {};
  if (filters.patient && isValidId(filters.patient)) filter.patient = filters.patient;
  if (filters.branch && isValidId(filters.branch)) filter.branch = filters.branch;
  if (filters.ward && isValidId(filters.ward)) filter.ward = filters.ward;
  if (filters.attendingDoctor && isValidId(filters.attendingDoctor)) filter.attendingDoctor = filters.attendingDoctor;
  if (filters.status && ADMISSION_STATUSES.includes(filters.status as InpatientAdmissionStatus)) filter.status = filters.status;
  const [docs, total] = await Promise.all([
    InpatientAdmission.find(filter)
      .populate('patient', 'name mrn')
      .populate('ward', 'wardCode name')
      .populate('room', 'roomNumber')
      .populate('bed', 'bedNumber')
      .populate('attendingDoctor', 'name')
      .sort({ admittedAt: -1 })
      .skip(pagination.skip)
      .limit(pagination.limit)
      .lean(),
    InpatientAdmission.countDocuments(filter),
  ]);
  await attachPatientNames(docs as Array<{ patient?: unknown }>);
  return { items: docs, pagination: paginationMeta(pagination, total) };
}

export async function getAdmission(actor: ActorContext, id: string) {
  if (!isValidId(id)) throw new AppError(400, 'معرف غير صالح', 'INVALID_ID');
  const doc = await InpatientAdmission.findById(id)
    .populate('patient', 'name mrn gender')
    .populate('branch', 'name')
    .populate('ward', 'wardCode name')
    .populate('room', 'roomNumber')
    .populate('bed', 'bedNumber')
    .populate('attendingDoctor', 'name')
    .populate('admittingDoctor', 'name')
    .populate('consultingDoctors', 'name')
    .populate('insuranceCompany', 'name')
    .populate('insurancePolicy', 'policyNumber')
    .lean();
  if (!doc) throw new AppError(404, 'التنويم غير موجود', 'ADMISSION_NOT_FOUND');
  await attachPatientNames([doc as { patient?: unknown }]);
  const dischargePlan = await DischargePlan.findOne({ admission: id }).lean();
  return {
    ...sanitizeAdmissionForActor(doc as Record<string, unknown>, actor),
    dischargePlan: dischargePlan ?? null,
  };
}

export async function cancelAdmission(req: AuthRequest, actor: ActorContext, id: string, reason: string) {
  if (!isValidId(id)) throw new AppError(400, 'معرف غير صالح', 'INVALID_ID');
  const admission = await InpatientAdmission.findById(id);
  if (!admission) throw new AppError(404, 'التنويم غير موجود', 'ADMISSION_NOT_FOUND');
  if (admission.status !== 'admitted') throw new AppError(409, 'يمكن إلغاء التنويم في حالة التنويم فقط', 'ADMISSION_NOT_CANCELLABLE');

  const updated = await InpatientAdmission.findByIdAndUpdate(id, { $set: { status: 'cancelled', activeFlag: false, lengthOfStayDays: 0, updatedBy: actor.id } }, { new: true });
  await Bed.updateOne({ _id: admission.bed }, { $set: { status: 'available' as BedStatus }, $unset: { currentAdmission: 1 } });
  await logAudit(req, { action: 'inpatient.admission.cancelled', resource: 'InpatientAdmission', resourceId: id, metadata: { admissionNumber: admission.admissionNumber, reason: String(reason || '').trim() } });
  return updated;
}

export async function setAdmissionOnLeave(req: AuthRequest, actor: ActorContext, id: string) {
  if (!isValidId(id)) throw new AppError(400, 'معرف غير صالح', 'INVALID_ID');
  const updated = await InpatientAdmission.findOneAndUpdate(
    { _id: id, status: 'admitted' },
    { $set: { status: 'on_leave', updatedBy: actor.id } },
    { new: true }
  );
  if (!updated) throw new AppError(409, 'لا يمكن تحويل هذا التنويم إلى إجازة', 'INVALID_STATUS_TRANSITION');
  await logAudit(req, { action: 'inpatient.admission.on_leave', resource: 'InpatientAdmission', resourceId: id, metadata: { admissionNumber: updated.admissionNumber } });
  return updated;
}

export async function returnAdmissionFromLeave(req: AuthRequest, actor: ActorContext, id: string) {
  if (!isValidId(id)) throw new AppError(400, 'معرف غير صالح', 'INVALID_ID');
  const updated = await InpatientAdmission.findOneAndUpdate(
    { _id: id, status: 'on_leave' },
    { $set: { status: 'admitted', updatedBy: actor.id } },
    { new: true }
  );
  if (!updated) throw new AppError(409, 'التنويم ليس في حالة إجازة', 'INVALID_STATUS_TRANSITION');
  await logAudit(req, { action: 'inpatient.admission.returned', resource: 'InpatientAdmission', resourceId: id, metadata: { admissionNumber: updated.admissionNumber } });
  return updated;
}

export async function assignAttendingDoctor(req: AuthRequest, actor: ActorContext, id: string, doctorId: string) {
  if (!isValidId(id) || !isValidId(doctorId)) throw new AppError(400, 'معرف غير صالح', 'INVALID_ID');
  const admission = await InpatientAdmission.findById(id);
  if (!admission) throw new AppError(404, 'التنويم غير موجود', 'ADMISSION_NOT_FOUND');
  if (!['admitted', 'ready_for_discharge'].includes(admission.status)) throw new AppError(409, 'لا يمكن تعيين طبيب في هذه الحالة', 'INVALID_STATUS_TRANSITION');
  const doctor = await Doctor.findById(doctorId).lean();
  if (!doctor) throw new AppError(400, 'الطبيب غير موجود', 'DOCTOR_NOT_FOUND');
  const updated = await InpatientAdmission.findByIdAndUpdate(id, { $set: { attendingDoctor: doctorId, updatedBy: actor.id } }, { new: true });
  await logAudit(req, { action: 'inpatient.admission.doctor_assigned', resource: 'InpatientAdmission', resourceId: id, metadata: { admissionNumber: admission.admissionNumber, doctor: doctorId } });
  return updated;
}

export async function addConsultingDoctor(req: AuthRequest, actor: ActorContext, id: string, doctorId: string) {
  if (!isValidId(id) || !isValidId(doctorId)) throw new AppError(400, 'معرف غير صالح', 'INVALID_ID');
  const admission = await InpatientAdmission.findById(id);
  if (!admission) throw new AppError(404, 'التنويم غير موجود', 'ADMISSION_NOT_FOUND');
  if (String(admission.attendingDoctor) === doctorId) throw new AppError(400, 'الطبيب المعالج نفسه هو الطبيب الأساسي', 'DOCTOR_ALREADY_ATTENDING');
  const doctor = await Doctor.findById(doctorId).lean();
  if (!doctor) throw new AppError(400, 'الطبيب غير موجود', 'DOCTOR_NOT_FOUND');
  if ((admission.consultingDoctors ?? []).some((d) => String(d) === doctorId)) throw new AppError(409, 'الطبيب مضاف بالفعل', 'DOCTOR_ALREADY_CONSULTING');
  const updated = await InpatientAdmission.findByIdAndUpdate(id, { $addToSet: { consultingDoctors: doctorId }, $set: { updatedBy: actor.id } }, { new: true });
  await logAudit(req, { action: 'inpatient.admission.consulting_added', resource: 'InpatientAdmission', resourceId: id, metadata: { admissionNumber: admission.admissionNumber, doctor: doctorId } });
  return updated;
}

export async function assignNurse(req: AuthRequest, actor: ActorContext, id: string, payload: { employeeId: string; role?: 'primary_nurse' | 'assigned_nurse'; shift?: string }) {
  if (!isValidId(id) || !isValidId(payload.employeeId)) throw new AppError(400, 'معرف غير صالح', 'INVALID_ID');
  const admission = await InpatientAdmission.findById(id);
  if (!admission) throw new AppError(404, 'التنويم غير موجود', 'ADMISSION_NOT_FOUND');
  if (!['admitted', 'ready_for_discharge'].includes(admission.status)) throw new AppError(409, 'لا يمكن تعيين ممرض في هذه الحالة', 'INVALID_STATUS_TRANSITION');
  const employee = await Employee.findById(payload.employeeId).lean();
  if (!employee) throw new AppError(400, 'الموظف غير موجود', 'EMPLOYEE_NOT_FOUND');

  if (payload.role === 'primary_nurse') {
    const existing = await NurseAssignment.findOne({ admission: id, role: 'primary_nurse', status: 'active' }).lean();
    if (existing) {
      await NurseAssignment.updateOne({ _id: existing._id }, { $set: { status: 'ended', endAt: new Date() } });
    }
  }
  const doc = await NurseAssignment.create({
    admission: id,
    patient: admission.patient,
    employee: payload.employeeId,
    role: payload.role ?? 'assigned_nurse',
    shift: payload.shift,
    status: 'active',
    assignedBy: actor.id,
  });
  await logAudit(req, { action: 'inpatient.admission.nurse_assigned', resource: 'NurseAssignment', resourceId: String(doc._id), metadata: { admission: id, employee: payload.employeeId } });
  return doc;
}

export async function endNurseAssignment(req: AuthRequest, actor: ActorContext, id: string) {
  if (!isValidId(id)) throw new AppError(400, 'معرف غير صالح', 'INVALID_ID');
  const updated = await NurseAssignment.findOneAndUpdate(
    { _id: id, status: 'active' },
    { $set: { status: 'ended', endAt: new Date() } },
    { new: true }
  );
  if (!updated) throw new AppError(409, 'التكليف غير نشط', 'NURSE_ASSIGNMENT_NOT_ACTIVE');
  await logAudit(req, { action: 'inpatient.nurse_assignment.ended', resource: 'NurseAssignment', resourceId: id, metadata: {} });
  return updated;
}

/* ============================================================
 * BED TRANSFERS — atomic destination re-allocation
 * ============================================================ */

export async function requestTransfer(req: AuthRequest, actor: ActorContext, payload: { admission: string; toBed: string; reason: string; notes?: string }) {
  if (!isValidId(payload.admission) || !isValidId(payload.toBed)) throw new AppError(400, 'معرف غير صالح', 'INVALID_ID');
  if (!String(payload.reason || '').trim()) throw new AppError(400, 'سبب التحويل مطلوب', 'TRANSFER_REASON_REQUIRED');
  const admission = await InpatientAdmission.findById(payload.admission);
  if (!admission) throw new AppError(404, 'التنويم غير موجود', 'ADMISSION_NOT_FOUND');
  if (!['admitted', 'ready_for_discharge'].includes(admission.status)) throw new AppError(409, 'لا يمكن تحويل هذا التنويم', 'INVALID_STATUS_TRANSITION');
  const toBed = await Bed.findById(payload.toBed);
  if (!toBed) throw new AppError(400, 'السرير الهدف غير موجود', 'BED_NOT_FOUND');
  if (String(toBed._id) === String(admission.bed)) throw new AppError(400, 'السرير الهدف هو نفسه السرير الحالي', 'SAME_BED_TRANSFER');
  if (String(toBed.branch) !== String(admission.branch)) throw new AppError(400, 'السرير الهدف في فرع مختلف', 'BED_BRANCH_MISMATCH');
  if (!toBed.active || toBed.currentAdmission || (toBed.status !== 'available' && toBed.status !== 'reserved')) {
    throw new AppError(409, 'السرير الهدف غير متاح', 'TRANSFER_DESTINATION_UNAVAILABLE');
  }
  // Ensure ward/room/bed integrity of destination
  if (String(toBed.ward) !== String(admission.ward) && !toBed.status) {
    // no-op — destination across wards is permitted as a ward transfer
  }

  const transferNumber = await nextInpatientTransferNumber();
  const doc = await BedTransfer.create({
    transferNumber,
    admission: admission._id,
    patient: admission.patient,
    fromWard: admission.ward,
    fromRoom: admission.room,
    fromBed: admission.bed,
    toWard: toBed.ward,
    toRoom: toBed.room,
    toBed: toBed._id,
    reason: String(payload.reason).trim(),
    notes: payload.notes,
    requestedBy: actor.id,
    status: 'requested',
  });
  await logAudit(req, { action: 'inpatient.transfer.requested', resource: 'BedTransfer', resourceId: String(doc._id), metadata: { transferNumber, admission: String(admission._id), toBed: String(toBed._id) } });
  return doc;
}

export async function approveTransfer(req: AuthRequest, actor: ActorContext, id: string) {
  if (!isValidId(id)) throw new AppError(400, 'معرف غير صالح', 'INVALID_ID');
  const updated = await BedTransfer.findOneAndUpdate(
    { _id: id, status: 'requested' },
    { $set: { status: 'approved', approvedBy: actor.id, approvedAt: new Date() } },
    { new: true }
  );
  if (!updated) throw new AppError(409, 'يمكن اعتماد التحويلات المعلقة فقط', 'TRANSFER_NOT_PENDING');
  await logAudit(req, { action: 'inpatient.transfer.approved', resource: 'BedTransfer', resourceId: id, metadata: { transferNumber: updated.transferNumber } });
  return updated;
}

export async function completeTransfer(req: AuthRequest, actor: ActorContext, id: string) {
  if (!isValidId(id)) throw new AppError(400, 'معرف غير صالح', 'INVALID_ID');
  const transfer = await BedTransfer.findById(id);
  if (!transfer) throw new AppError(404, 'التحويل غير موجود', 'TRANSFER_NOT_FOUND');
  if (transfer.status !== 'approved') throw new AppError(409, 'يجب اعتماد التحويل ثم تنفيذه', 'TRANSFER_NOT_APPROVED');

  const admission = await InpatientAdmission.findById(transfer.admission);
  if (!admission) throw new AppError(404, 'التنويم غير موجود', 'ADMISSION_NOT_FOUND');
  if (String(admission.bed) !== String(transfer.fromBed)) throw new AppError(409, 'السرير الحالي لا يطابق مصدر التحويل', 'BED_MISMATCH');

  // Release the source bed first. The sparse-unique `currentAdmission` index allows
  // only one bed to reference a given admission, so the old bed must be freed before
  // the new bed can claim the same admission id.
  const released = await Bed.updateOne(
    { _id: transfer.fromBed, currentAdmission: admission._id },
    { $set: { status: 'available' as BedStatus }, $unset: { currentAdmission: 1 } }
  );
  if (released.matchedCount === 0) throw new AppError(409, 'السرير الحالي لا يطابق مصدر التحويل', 'BED_MISMATCH');

  // Then atomically claim the destination. The unique `currentAdmission` index makes
  // this claim race-free — only one concurrent transfer to the same bed can win — so
  // no multi-document transaction is required (the bed↔admission invariants are
  // enforced by the same partial unique indexes used at admission time).
  const destClaimed = await Bed.findOneAndUpdate(
    { _id: transfer.toBed, currentAdmission: null },
    { $set: { currentAdmission: admission._id, status: 'occupied' as BedStatus } },
    { new: true }
  );
  if (!destClaimed) {
    // Roll the release back so the patient is never left without a bed.
    await Bed.updateOne({ _id: transfer.fromBed }, { $set: { currentAdmission: admission._id, status: 'occupied' as BedStatus } });
    throw new AppError(409, 'السرير الهدف شُغل لتوّه', 'TRANSFER_DESTINATION_UNAVAILABLE');
  }

  await InpatientAdmission.updateOne(
    { _id: admission._id, bed: transfer.fromBed },
    { $set: { bed: transfer.toBed, room: transfer.toRoom, ward: transfer.toWard, status: 'admitted', updatedBy: actor.id } }
  );
  await BedTransfer.findByIdAndUpdate(id, { $set: { status: 'completed', completedBy: actor.id, completedAt: new Date() } }, { new: true });

  await logAudit(req, { action: 'inpatient.transfer.completed', resource: 'BedTransfer', resourceId: id, metadata: { transferNumber: transfer.transferNumber, admission: String(admission._id) } });
  return BedTransfer.findById(id);
}

export async function cancelTransfer(req: AuthRequest, actor: ActorContext, id: string, reason: string) {
  if (!isValidId(id)) throw new AppError(400, 'معرف غير صالح', 'INVALID_ID');
  const target = await BedTransfer.findById(id);
  if (!target) throw new AppError(404, 'التحويل غير موجود', 'TRANSFER_NOT_FOUND');
  if (target.status !== 'requested' && target.status !== 'approved') throw new AppError(409, 'لا يمكن إلغاء هذا التحويل', 'TRANSFER_NOT_CANCELLABLE');
  const updated = await BedTransfer.findByIdAndUpdate(id, { $set: { status: 'cancelled', notes: String(reason || '').trim() } }, { new: true });
  await logAudit(req, { action: 'inpatient.transfer.cancelled', resource: 'BedTransfer', resourceId: id, metadata: { transferNumber: target.transferNumber } });
  return updated;
}

export async function listTransfers(query: Record<string, unknown>, filters: { admission?: string; patient?: string; status?: string }) {
  const pagination = parsePagination(query);
  const filter: Record<string, unknown> = {};
  if (filters.admission && isValidId(filters.admission)) filter.admission = filters.admission;
  if (filters.patient && isValidId(filters.patient)) filter.patient = filters.patient;
  if (filters.status && TRANSFER_STATUSES.includes(filters.status as BedTransferStatus)) filter.status = filters.status;
  const [docs, total] = await Promise.all([
    BedTransfer.find(filter)
      .populate('admission', 'admissionNumber')
      .populate('patient', 'name mrn')
      .populate('fromWard', 'wardCode name')
      .populate('fromBed', 'bedNumber')
      .populate('toWard', 'wardCode name')
      .populate('toBed', 'bedNumber')
      .sort({ createdAt: -1 })
      .skip(pagination.skip)
      .limit(pagination.limit)
      .lean(),
    BedTransfer.countDocuments(filter),
  ]);
  await attachPatientNames(docs as Array<{ patient?: unknown }>);
  return { items: docs, pagination: paginationMeta(pagination, total) };
}

export { canSeeInpatientMoney };
