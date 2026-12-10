import { Request, Response, NextFunction } from 'express';
import mongoose from 'mongoose';
import type { DiagnosticDomain } from '../models/DiagnosticOrder';
import Patient from '../models/Patient';
import Doctor from '../models/Doctor';
import type { AuthRequest } from '../types';
import { AppError } from '../services/invoiceService';
import { assertDoctorPatientAccess } from '../services/careAccess';
import {
  acceptOrder,
  amendResult,
  cancelOrder,
  collectSpecimen,
  createOrder,
  finalizeResult,
  getOrderDetailForActor,
  getPatientResultDetail,
  invoiceFromOrder,
  listOrders,
  listPatientFinalizedResults,
  markPerformed,
  requireClinicalVisibilityFor,
  reviewResult,
  scopeQueryForActor,
  startProcessing,
  submitResult,
} from '../services/diagnosticService';

/* Controllers stay thin: parse → delegate → shape. All rules live in the service. */

function actorOf(req: AuthRequest) {
  return { id: req.user!.id, role: req.user!.role };
}

function parsePageLimit(req: Request): { page: number; limit: number } {
  const page = Math.max(Number(req.query.page) || 1, 1);
  const limit = Math.min(Math.max(Number(req.query.limit) || 20, 1), 100);
  return { page, limit };
}

export async function createOrderHandler(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const order = await createOrder(req, actorOf(req), {
      domain: req.body.domain,
      patientId: req.body.patientId,
      doctorId: req.body.doctorId,
      visitId: req.body.visitId,
      appointmentId: req.body.appointmentId,
      priority: req.body.priority,
      clinicalIndication: req.body.clinicalIndication,
      notes: req.body.notes,
      items: req.body.items,
    });
    /* The creator always receives a price-free payload — orders carry no money */
    const actor = actorOf(req);
    res.status(201).json({
      success: true,
      order: sanitizeOrder(order, requireClinicalVisibilityFor(actor, order.domain), actor.role === 'hospital_admin'),
    });
  } catch (e) {
    next(e);
  }
}

/* Operational DTO — strips clinical content for roles without visibility
   and the billing reference from everyone but admins (§15) */
function sanitizeOrder(order: unknown, includeClinical: boolean, includeFinancial: boolean) {
  const o = JSON.parse(JSON.stringify(order)) as Record<string, any>;
  if (!includeFinancial) delete o.billedInvoice;
  if (!includeClinical) delete o.specimen;
  return o;
}

export async function listOrdersHandler(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const actor = actorOf(req);
    const { page, limit } = parsePageLimit(req);
    const filters = {
      domain: (req.query.domain as string || '') as DiagnosticDomain | '',
      status: (req.query.status as string) || '',
      priority: (req.query.priority as string) || '',
      patientId: (req.query.patientId as string) || '',
      doctorId: (req.query.doctorId as string) || '',
      from: req.query.from ? new Date(String(req.query.from)) : undefined,
      to: req.query.to ? (() => { const d = new Date(String(req.query.to)); if (/^\d{4}-\d{2}-\d{2}$/.test(String(req.query.to))) d.setHours(23, 59, 59, 999); return d; })() : undefined,
      q: (req.query.q as string) || '',
      page,
      limit,
    };
    const query = scopeQueryForActor(actor, filters);
    const { orders, total } = await listOrders(query, page, limit);
    /* Technicians receive single-domain lists (query is domain-scoped), so the
       first row determines clinical visibility for everyone consistently */
    const includeClinical = orders.length
      ? (await import('../services/diagnosticService')).requireClinicalVisibilityFor(actor, orders[0].domain)
      : true;
    const includeFinancial = actor.role === 'hospital_admin';
    res.json({
      success: true,
      orders: orders.map((o) => sanitizeOrder(o, includeClinical, includeFinancial)),
      pagination: { page, limit, total, pages: Math.ceil(total / limit) || 1 },
    });
  } catch (e) {
    next(e);
  }
}

export async function getOrderHandler(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const actor = actorOf(req);
    const { order, result, includeClinical } = await getOrderDetailForActor(req, actor, String(req.params.id));
    const payload: Record<string, unknown> = {
      success: true,
      order: sanitizeOrder(order, includeClinical, actor.role === 'hospital_admin'),
      result: includeClinical ? result : null,
      includeClinical,
    };
    res.json(payload);
  } catch (e) {
    next(e);
  }
}

export async function acceptOrderHandler(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const order = await acceptOrder(req, actorOf(req), String(req.params.id));
    res.json({ success: true, order });
  } catch (e) {
    next(e);
  }
}

export async function collectSpecimenHandler(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const order = await collectSpecimen(req, actorOf(req), String(req.params.id), {
      type: req.body.type,
      accessionNumber: req.body.accessionNumber,
      collectedAt: req.body.collectedAt ? new Date(req.body.collectedAt) : undefined,
      notes: req.body.notes,
    });
    res.json({ success: true, order });
  } catch (e) {
    next(e);
  }
}

export async function startOrderHandler(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const order = await startProcessing(req, actorOf(req), String(req.params.id));
    res.json({ success: true, order });
  } catch (e) {
    next(e);
  }
}

export async function performOrderHandler(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const order = await markPerformed(req, actorOf(req), String(req.params.id));
    res.json({ success: true, order });
  } catch (e) {
    next(e);
  }
}

export async function cancelOrderHandler(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const order = await cancelOrder(req, actorOf(req), String(req.params.id), String(req.body.reason));
    res.json({ success: true, order });
  } catch (e) {
    next(e);
  }
}

export async function submitResultHandler(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const result = await submitResult(req, actorOf(req), String(req.params.id), {
      values: req.body.values,
      findings: req.body.findings,
      impression: req.body.impression,
      reportText: req.body.reportText,
    });
    res.status(201).json({ success: true, result });
  } catch (e) {
    next(e);
  }
}

export async function finalizeResultHandler(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const result = await finalizeResult(req, actorOf(req), String(req.params.id));
    res.json({ success: true, result });
  } catch (e) {
    next(e);
  }
}

export async function amendResultHandler(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const result = await amendResult(req, actorOf(req), String(req.params.id), String(req.body.reason), {
      values: req.body.values,
      findings: req.body.findings,
      impression: req.body.impression,
      reportText: req.body.reportText,
    });
    res.json({ success: true, result });
  } catch (e) {
    next(e);
  }
}

export async function reviewResultHandler(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const result = await reviewResult(req, actorOf(req), String(req.params.id), req.body.notes);
    res.json({ success: true, result });
  } catch (e) {
    next(e);
  }
}

export async function invoiceOrderHandler(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const { invoice, existed } = await invoiceFromOrder(req, actorOf(req), String(req.params.id));
    res.status(existed ? 200 : 201).json({ success: true, invoice, existed });
  } catch (e) {
    next(e);
  }
}

/* -------- Patient self-service (§9) — ownership enforced in service -------- */

export async function myResultsHandler(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const { page, limit } = parsePageLimit(req);
    const patient = await Patient.findOne({ user: req.user!.id }).select('_id');
    if (!patient) throw new AppError(404, 'الملف الطبي غير مرتبط بهذا الحساب', 'PATIENT_PROFILE_MISSING');
    const { rows, total } = await listPatientFinalizedResults(String(patient._id), page, limit);
    res.json({
      success: true,
      results: rows.map((r) => ({
        orderId: r._id,
        domain: r.domain,
        orderNumber: r.orderNumber,
        testNames: (r.items || []).map((i: { serviceName: string }) => i.serviceName),
        resultStatus: r.resultStatus,
        version: r.version,
        finalizedAt: r.finalizedAt,
        completedAt: r.completedAt,
      })),
      pagination: { page, limit, total, pages: Math.ceil(total / limit) || 1 },
    });
  } catch (e) {
    next(e);
  }
}

export async function myResultDetailHandler(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const { order, result } = await getPatientResultDetail(req.user!.id, String(req.params.id));
    res.json({
      success: true,
      result: {
        orderId: order._id,
        domain: order.domain,
        orderNumber: order.orderNumber,
        tests: (order.items || []).map((i: { serviceCode: string; serviceName: string }) => ({ code: i.serviceCode, name: i.serviceName })),
        orderedAt: order.orderedAt,
        completedAt: order.completedAt,
        status: result.status,
        version: result.currentVersion,
        finalizedAt: result.finalizedAt,
        values: result.versions[result.currentVersion - 1]?.values || [],
        findings: result.versions[result.currentVersion - 1]?.findings,
        impression: result.versions[result.currentVersion - 1]?.impression,
        reportText: result.versions[result.currentVersion - 1]?.reportText,
        amendmentReason: result.versions[result.currentVersion - 1]?.amendmentReason,
        doctorNotes: result.doctorNotes,
      },
    });
  } catch (e) {
    next(e);
  }
}

/* -------- Medical-record timeline integration (§10) -------- */

export async function patientDiagnosticsHandler(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const patientId = String(req.params.patientId);
    if (!mongoose.isValidObjectId(patientId)) throw new AppError(400, 'معرف غير صالح', 'INVALID_ID');
    /* Reading another patient's diagnostics needs a real relationship:
       a doctor must have treated the patient, a patient only sees their own
       record, hospital admins see everything, every other role is refused. */
    const role = req.user?.role || '';
    const isAdmin = ['admin', 'hospital_admin', 'super_admin'].includes(role);
    if (!isAdmin) {
      if (role === 'doctor') {
        const doctor = await Doctor.findOne({ user: req.user?.id }).select('_id');
        if (!doctor) throw new AppError(403, 'حساب الطبيب غير مرتبط بملف طبيب', 'DOCTOR_PROFILE_REQUIRED');
        await assertDoctorPatientAccess(String(doctor._id), patientId);
      } else if (role === 'patient') {
        const own = await Patient.findOne({ user: req.user?.id }).select('_id');
        if (!own || String(own._id) !== patientId) {
          throw new AppError(403, 'غير مصرح لك بعرض هذا السجل', 'FORBIDDEN');
        }
      } else {
        throw new AppError(403, 'غير مصرح لك بعرض السجل التشخيصي لهذا المريض', 'FORBIDDEN');
      }
    }
    const { page, limit } = parsePageLimit(req);
    /* Bounded reference rows — never copies into the Patient document */
    const { orders, total } = await listOrders(
      { patient: new mongoose.Types.ObjectId(patientId) },
      page,
      limit
    );
    res.json({
      success: true,
      diagnostics: orders.map((o) => ({
        _id: o._id,
        domain: o.domain,
        orderNumber: o.orderNumber,
        status: o.status,
        priority: o.priority,
        testNames: (o.items || []).map((i: { serviceName: string }) => i.serviceName),
        orderedAt: o.orderedAt,
        completedAt: o.completedAt,
      })),
      pagination: { page, limit, total, pages: Math.ceil(total / limit) || 1 },
    });
  } catch (e) {
    next(e);
  }
}
