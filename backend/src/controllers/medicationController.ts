import { Response, NextFunction } from 'express';
import Medication, {
  DOSAGE_FORMS,
  MEDICATION_ROUTES,
  normalizeMedicationName,
} from '../models/Medication';
import Prescription from '../models/Prescription';
import { AuthRequest } from '../types';
import { logAudit } from '../services/auditService';
import { parsePagination, paginationMeta } from '../utils/pagination';

/* Medication catalog = master data only. No stock, no money (Phase 6 scope).
   Archiving preserves history; hard delete is blocked once referenced. */

function sanitizeMedicationInput(body: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (body.code !== undefined) out.code = String(body.code).trim().toUpperCase();
  if (body.genericName !== undefined) out.genericName = String(body.genericName).trim();
  if (body.brandName !== undefined) out.brandName = String(body.brandName ?? '').trim();
  if (body.strength !== undefined) out.strength = String(body.strength ?? '').trim();
  if (body.dosageForm !== undefined) out.dosageForm = body.dosageForm;
  if (body.route !== undefined) out.route = body.route;
  if (body.unit !== undefined) out.unit = String(body.unit ?? '').trim();
  if (body.description !== undefined) out.description = String(body.description ?? '').trim();
  if (body.instructions !== undefined) out.instructions = String(body.instructions ?? '').trim();
  if (body.requiresPrescription !== undefined) out.requiresPrescription = Boolean(body.requiresPrescription);
  if (body.controlled !== undefined) out.controlled = Boolean(body.controlled);
  return out;
}

export const createMedication = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const payload = sanitizeMedicationInput(req.body);

    /* Duplicate guard on normalized names among ACTIVE entries */
    const genericNorm = normalizeMedicationName(String(payload.genericName || ''));
    const brandNorm = normalizeMedicationName(String(payload.brandName || ''));
    const dupeQuery: Record<string, unknown>[] = [];
    if (genericNorm) dupeQuery.push({ genericNameNormalized: genericNorm });
    if (brandNorm) dupeQuery.push({ brandNameNormalized: brandNorm });
    if (dupeQuery.length > 0) {
      const existing = await Medication.findOne({ $or: dupeQuery, active: true }).lean();
      if (existing) {
        res.status(409).json({
          success: false,
          code: 'MEDICATION_DUPLICATE',
          message: `يوجد دواء بنفس الاسم في الدليل (${(existing as any).code})`,
        });
        return;
      }
    }

    const med = await Medication.create({
      ...payload,
      createdBy: req.user?.id,
    });

    await logAudit(req, {
      action: 'medication.created',
      resource: 'Medication',
      resourceId: String(med._id),
      metadata: { code: med.code, genericName: med.genericName },
    });

    res.status(201).json({ success: true, medication: med });
  } catch (error) {
    next(error);
  }
};

export const updateMedication = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const med = await Medication.findById(req.params.id);
    if (!med) {
      res.status(404).json({ success: false, code: 'MEDICATION_NOT_FOUND', message: 'الدواء غير موجود' });
      return;
    }

    const payload = sanitizeMedicationInput(req.body);
    Object.assign(med, payload);
    med.updatedBy = req.user?.id as any;
    await med.save();

    await logAudit(req, {
      action: 'medication.updated',
      resource: 'Medication',
      resourceId: String(med._id),
      metadata: { fields: Object.keys(payload) },
    });

    res.json({ success: true, medication: med });
  } catch (error) {
    next(error);
  }
};

/** Soft archive — history must stay readable forever. */
export const archiveMedication = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const med = await Medication.findById(req.params.id);
    if (!med) {
      res.status(404).json({ success: false, code: 'MEDICATION_NOT_FOUND', message: 'الدواء غير موجود' });
      return;
    }
    med.active = !med.active; // toggle archive/unarchive
    med.updatedBy = req.user?.id as any;
    await med.save();

    await logAudit(req, {
      action: med.active ? 'medication.unarchived' : 'medication.archived',
      resource: 'Medication',
      resourceId: String(med._id),
      metadata: { code: med.code },
    });

    res.json({ success: true, medication: med });
  } catch (error) {
    next(error);
  }
};

export const getMedication = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const med = await Medication.findById(req.params.id);
    if (!med) {
      res.status(404).json({ success: false, code: 'MEDICATION_NOT_FOUND', message: 'الدواء غير موجود' });
      return;
    }
    res.json({ success: true, medication: med });
  } catch (error) {
    next(error);
  }
};

/**
 * Catalog search/list. Filters: q (prefix/exact on normalized names or exact
 * code), active, dosageForm, route. Paginated (clamped ≤100).
 */
export const listMedications = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { page, limit, skip } = parsePagination(req.query as Record<string, unknown>);
    const query: Record<string, unknown> = {};

    if (req.query.active === 'true') query.active = true;
    else if (req.query.active === 'false') query.active = false;

    const form = String(req.query.dosageForm || '');
    if (form && DOSAGE_FORMS.includes(form as any)) query.dosageForm = form;

    const route = String(req.query.route || '');
    if (route && MEDICATION_ROUTES.includes(route as any)) query.route = route;

    const q = String(req.query.q || '').trim().toLowerCase().replace(/\s+/g, ' ');
    if (q) {
      const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      query.$or = [
        { code: new RegExp(`^${escaped}$`, 'i') },
        { genericNameNormalized: new RegExp(`^${escaped}`) },
        { brandNameNormalized: new RegExp(`^${escaped}`) },
        { genericNameNormalized: new RegExp(escaped) },
      ];
    }

    const [docs, total] = await Promise.all([
      Medication.find(query)
        .sort({ active: -1, genericNameNormalized: 1 })
        .skip(skip)
        .limit(limit),
      Medication.countDocuments(query),
    ]);

    res.json({ success: true, medications: docs, pagination: paginationMeta({ page, limit, skip }, total) });
  } catch (error) {
    next(error);
  }
};

/** Referenced-history guard used before hard deletes (defensive; UI archives). */
export async function countPrescriptionsReferencing(medicationId: string): Promise<number> {
  return Prescription.countDocuments({ 'items.medicationId': medicationId });
}
