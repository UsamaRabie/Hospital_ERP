import { Response, NextFunction } from 'express';
import type { AuthRequest } from '../types';
import { actorOf } from '../services/inpatientDto';
import * as wardSvc from '../services/inpatientWardService';
import * as admSvc from '../services/inpatientAdmissionService';
import * as clinSvc from '../services/inpatientClinicalService';
import * as disSvc from '../services/inpatientDischargeService';
import * as anSvc from '../services/inpatientAnalyticsService';
import User from '../models/User';

type H = (req: AuthRequest, res: Response, next: NextFunction) => Promise<void>;

const wrap =
  (fn: (req: AuthRequest, res: Response) => Promise<unknown>): H =>
  async (req, res, next) => {
    try {
      const data = await fn(req, res);
      if (!res.writableEnded) res.json({ success: true, ...(data as object) });
    } catch (error) {
      next(error);
    }
  };

/* ==================== WARD ==================== */
export const createWardHandler = wrap(async (req) => ({ ward: await wardSvc.createWard(req, actorOf(req), req.body) }));
export const updateWardHandler = wrap(async (req) => ({ ward: await wardSvc.updateWard(req, actorOf(req), req.params.id, req.body) }));
export const setWardActiveHandler = wrap(async (req) => ({ ward: await wardSvc.setWardActive(req, actorOf(req), req.params.id, req.body.active === true) }));
export const listWardsHandler = wrap(async (req) =>
  wardSvc.listWards(req.query as Record<string, unknown>, {
    branch: req.query.branchId as string | undefined,
    active: req.query.active as string | undefined,
    wardType: req.query.wardType as string | undefined,
  })
);
export const getWardHandler = wrap(async (req) => ({ ward: await wardSvc.getWard(req.params.id) }));

/* ==================== ROOM ==================== */
export const createRoomHandler = wrap(async (req) => ({ room: await wardSvc.createRoom(req, actorOf(req), req.body) }));
export const updateRoomHandler = wrap(async (req) => ({ room: await wardSvc.updateRoom(req, actorOf(req), req.params.id, req.body) }));
export const setRoomStatusHandler = wrap(async (req) => ({ room: await wardSvc.setRoomStatus(req, actorOf(req), req.params.id, req.body.status) }));
export const listRoomsHandler = wrap(async (req) =>
  wardSvc.listRooms(req.query as Record<string, unknown>, {
    ward: req.query.wardId as string | undefined,
    branch: req.query.branchId as string | undefined,
    status: req.query.status as string | undefined,
  })
);

/* ==================== BED ==================== */
export const createBedHandler = wrap(async (req) => ({ bed: await wardSvc.createBed(req, actorOf(req), req.body) }));
export const updateBedHandler = wrap(async (req) => ({ bed: await wardSvc.updateBed(req, actorOf(req), req.params.id, req.body) }));
export const setBedStatusHandler = wrap(async (req) => ({ bed: await wardSvc.setBedStatus(req, actorOf(req), req.params.id, req.body.status, req.body.maintenanceReason) }));
export const listBedsHandler = wrap(async (req) =>
  wardSvc.listBeds(req.query as Record<string, unknown>, {
    room: req.query.roomId as string | undefined,
    ward: req.query.wardId as string | undefined,
    branch: req.query.branchId as string | undefined,
    status: req.query.status as string | undefined,
  })
);
export const bedAvailabilityHandler = wrap(async (req) => ({
  board: await wardSvc.bedAvailabilityBoard({
    branch: req.query.branchId as string | undefined,
    ward: req.query.wardId as string | undefined,
    bedType: req.query.bedType as string | undefined,
  }),
}));

/* ==================== ADMISSION REQUESTS ==================== */
export const createAdmissionRequestHandler = wrap(async (req) => ({ request: await admSvc.createAdmissionRequest(req, actorOf(req), req.body) }));
export const approveAdmissionRequestHandler = wrap(async (req) => ({ request: await admSvc.approveAdmissionRequest(req, actorOf(req), req.params.id) }));
export const rejectAdmissionRequestHandler = wrap(async (req) => ({ request: await admSvc.rejectAdmissionRequest(req, actorOf(req), req.params.id, String(req.body.reason ?? '')) }));
export const cancelAdmissionRequestHandler = wrap(async (req) => ({ request: await admSvc.cancelAdmissionRequest(req, actorOf(req), req.params.id) }));
export const listAdmissionRequestsHandler = wrap(async (req) =>
  admSvc.listAdmissionRequests(req.query as Record<string, unknown>, {
    patient: req.query.patientId as string | undefined,
    branch: req.query.branchId as string | undefined,
    status: req.query.status as string | undefined,
  })
);
export const getAdmissionRequestHandler = wrap(async (req) => ({ request: await admSvc.getAdmissionRequest(req.params.id) }));

/* ==================== ADMISSIONS ==================== */
export const admitHandler = wrap(async (req) => ({ admission: await admSvc.admitPatient(req, actorOf(req), req.body) }));
export const listAdmissionsHandler = wrap(async (req) =>
  admSvc.listAdmissions(req.query as Record<string, unknown>, {
    patient: req.query.patientId as string | undefined,
    branch: req.query.branchId as string | undefined,
    ward: req.query.wardId as string | undefined,
    status: req.query.status as string | undefined,
    attendingDoctor: req.query.doctorId as string | undefined,
  })
);
export const getAdmissionHandler = wrap(async (req) => ({ admission: await admSvc.getAdmission(actorOf(req), req.params.id) }));
export const cancelAdmissionHandler = wrap(async (req) => ({ admission: await admSvc.cancelAdmission(req, actorOf(req), req.params.id, String(req.body.reason ?? '')) }));
export const admissionOnLeaveHandler = wrap(async (req) => ({ admission: await admSvc.setAdmissionOnLeave(req, actorOf(req), req.params.id) }));
export const admissionReturnHandler = wrap(async (req) => ({ admission: await admSvc.returnAdmissionFromLeave(req, actorOf(req), req.params.id) }));
export const assignAttendingDoctorHandler = wrap(async (req) => ({ admission: await admSvc.assignAttendingDoctor(req, actorOf(req), req.params.id, String(req.body.doctorId ?? '')) }));
export const addConsultingDoctorHandler = wrap(async (req) => ({ admission: await admSvc.addConsultingDoctor(req, actorOf(req), req.params.id, String(req.body.doctorId ?? '')) }));
export const assignNurseHandler = wrap(async (req) => ({ assignment: await admSvc.assignNurse(req, actorOf(req), req.params.id, req.body) }));
export const endNurseAssignmentHandler = wrap(async (req) => ({ assignment: await admSvc.endNurseAssignment(req, actorOf(req), req.params.id) }));

/* ==================== TRANSFERS ==================== */
export const requestTransferHandler = wrap(async (req) => ({ transfer: await admSvc.requestTransfer(req, actorOf(req), req.body) }));
export const approveTransferHandler = wrap(async (req) => ({ transfer: await admSvc.approveTransfer(req, actorOf(req), req.params.id) }));
export const completeTransferHandler = wrap(async (req) => ({ transfer: await admSvc.completeTransfer(req, actorOf(req), req.params.id) }));
export const cancelTransferHandler = wrap(async (req) => ({ transfer: await admSvc.cancelTransfer(req, actorOf(req), req.params.id, String(req.body.reason ?? '')) }));
export const listTransfersHandler = wrap(async (req) =>
  admSvc.listTransfers(req.query as Record<string, unknown>, {
    admission: req.query.admissionId as string | undefined,
    patient: req.query.patientId as string | undefined,
    status: req.query.status as string | undefined,
  })
);

/* ==================== CLINICAL ==================== */
export const createEncounterHandler = wrap(async (req) => ({ encounter: await clinSvc.createEncounter(req, actorOf(req), req.body) }));
export const updateEncounterHandler = wrap(async (req) => ({ encounter: await clinSvc.updateEncounter(req, actorOf(req), req.params.id, req.body) }));
export const finalizeEncounterHandler = wrap(async (req) => ({ encounter: await clinSvc.finalizeEncounter(req, actorOf(req), req.params.id) }));
export const listEncountersHandler = wrap(async (req) =>
  clinSvc.listEncounters(req.query as Record<string, unknown>, {
    admission: req.query.admissionId as string | undefined,
    patient: req.query.patientId as string | undefined,
    doctor: req.query.doctorId as string | undefined,
    status: req.query.status as string | undefined,
  })
);

export const createProgressNoteHandler = wrap(async (req) => ({ note: await clinSvc.createProgressNote(req, actorOf(req), req.body) }));
export const updateProgressNoteHandler = wrap(async (req) => ({ note: await clinSvc.updateProgressNote(req, actorOf(req), req.params.id, req.body) }));
export const finalizeProgressNoteHandler = wrap(async (req) => ({ note: await clinSvc.finalizeProgressNote(req, actorOf(req), req.params.id) }));
export const amendProgressNoteHandler = wrap(async (req) => ({ note: await clinSvc.amendProgressNote(req, actorOf(req), req.params.id, String(req.body.note ?? '')) }));
export const listProgressNotesHandler = wrap(async (req) =>
  clinSvc.listProgressNotes(req.query as Record<string, unknown>, {
    admission: req.query.admissionId as string | undefined,
    patient: req.query.patientId as string | undefined,
    status: req.query.status as string | undefined,
  })
);

export const recordVitalHandler = wrap(async (req) => ({ vital: await clinSvc.recordVital(req, actorOf(req), req.body) }));
export const listVitalsHandler = wrap(async (req) =>
  clinSvc.listVitals(req.query as Record<string, unknown>, {
    admission: req.query.admissionId as string | undefined,
    patient: req.query.patientId as string | undefined,
  })
);
export const latestVitalsHandler = wrap(async (req) => ({
  vital: await clinSvc.latestVitals({
    admission: req.query.admissionId as string | undefined,
    patient: req.query.patientId as string | undefined,
  }),
}));

export const scheduleMedicationHandler = wrap(async (req) => ({ administration: await clinSvc.scheduleMedication(req, actorOf(req), req.body) }));
export const administerMedicationHandler = wrap(async (req) => ({ administration: await clinSvc.administerMedication(req, actorOf(req), req.params.id) }));
export const updateMedAdminStatusHandler = wrap(async (req) => ({ administration: await clinSvc.updateMedAdminStatus(req, actorOf(req), req.params.id, req.body.status, String(req.body.reason ?? '')) }));
export const listMedAdministrationsHandler = wrap(async (req) =>
  clinSvc.listMedAdministrations(req.query as Record<string, unknown>, {
    admission: req.query.admissionId as string | undefined,
    patient: req.query.patientId as string | undefined,
    status: req.query.status as string | undefined,
  })
);

/* ==================== DISCHARGE ==================== */
export const upsertDischargePlanHandler = wrap(async (req) => ({ plan: await disSvc.upsertDischargePlan(req, actorOf(req), req.params.admissionId, req.body) }));
export const getDischargePlanHandler = wrap(async (req) => ({ plan: await disSvc.getDischargePlan(req.params.admissionId) }));
export const createDischargeSummaryHandler = wrap(async (req) => ({ summary: await disSvc.createDischargeSummary(req, actorOf(req), req.body) }));
export const updateDischargeSummaryHandler = wrap(async (req) => ({ summary: await disSvc.updateDischargeSummary(req, actorOf(req), req.params.id, req.body) }));
export const signDischargeSummaryHandler = wrap(async (req) => ({ summary: await disSvc.signDischargeSummary(req, actorOf(req), req.params.id) }));
export const amendDischargeSummaryHandler = wrap(async (req) => ({ summary: await disSvc.amendDischargeSummary(req, actorOf(req), req.params.id, String(req.body.note ?? '')) }));
export const getDischargeSummaryHandler = wrap(async (req) => ({ summary: await disSvc.getDischargeSummary(req.params.admissionId) }));
export const processDischargeHandler = wrap(async (req) => ({ admission: await disSvc.processDischarge(req, actorOf(req), req.params.id, req.body) }));

/* ==================== ANALYTICS ==================== */
export const inpatientDashboardHandler = wrap(async (req) =>
  anSvc.inpatientDashboard({
    branch: req.query.branchId as string | undefined,
    ward: req.query.wardId as string | undefined,
    from: req.query.from as string | undefined,
    to: req.query.to as string | undefined,
  })
);
export const occupancyAnalyticsHandler = wrap(async (req) =>
  anSvc.occupancyAnalytics({
    branch: req.query.branchId as string | undefined,
    ward: req.query.wardId as string | undefined,
  })
);
export const admissionTrendAnalyticsHandler = wrap(async (req) =>
  anSvc.admissionTrendAnalytics({
    branch: req.query.branchId as string | undefined,
    ward: req.query.wardId as string | undefined,
    from: req.query.from as string | undefined,
    to: req.query.to as string | undefined,
  })
);
export const dischargeTrendAnalyticsHandler = wrap(async (req) =>
  anSvc.dischargeTrendAnalytics({
    branch: req.query.branchId as string | undefined,
    ward: req.query.wardId as string | undefined,
    from: req.query.from as string | undefined,
    to: req.query.to as string | undefined,
  })
);
export const censusAnalyticsHandler = wrap(async (req) =>
  anSvc.censusAnalytics({
    branch: req.query.branchId as string | undefined,
    ward: req.query.wardId as string | undefined,
  })
);

/* Staff picker for admission assignment. Returns name + role only, so the
   admitting nurse or doctor never needs hr.employees.view (which would open
   the whole employee file, salaries included). */
export const listAssignableStaffHandler: H = async (_req, res) => {
  const users = await User.find({ role: { $in: ['nurse', 'doctor'] }, isActive: true })
    .select('name role')
    .sort('name')
    .limit(500);
  res.json({
    success: true,
    staff: users.map((u: any) => ({ _id: u._id, name: u.name, role: u.role })),
  });
};
