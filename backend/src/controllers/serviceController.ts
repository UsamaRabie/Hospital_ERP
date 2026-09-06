import { Response, NextFunction } from 'express';
import mongoose from 'mongoose';
import Service from '../models/Service';
import Invoice from '../models/Invoice';
import Department from '../models/Department';
import { AuthRequest } from '../types';
import { logAudit } from '../services/auditService';
import { AppError } from '../services/invoiceService';
import { round2 } from '../services/billingMath';
import { escapeRegexSafe } from '../utils/helpers';

const ALLOWED_CATEGORIES = ['consultation', 'lab', 'imaging', 'procedure', 'other'] as const;
type Category = (typeof ALLOWED_CATEGORIES)[number];

function isCategory(v: unknown): v is Category {
  return typeof v === 'string' && (ALLOWED_CATEGORIES as readonly string[]).includes(v);
}

/* Whitelist builder — never pass req.body through to the model */
function extractServicePayload(body: Record<string, unknown>) {
  const payload: Record<string, unknown> = {};
  if (body.name !== undefined) payload.name = String(body.name).trim();
  if (body.description !== undefined) payload.description = String(body.description).trim();
  if (body.category !== undefined) {
    if (!isCategory(body.category)) throw new AppError(400, 'تصنيف الخدمة غير صالح');
    payload.category = body.category;
  }
  if (body.defaultPrice !== undefined) {
    const price = Number(body.defaultPrice);
    if (!Number.isFinite(price) || price < 0) throw new AppError(400, 'السعر غير صالح');
    payload.defaultPrice = round2(price); /* money is always 2dp — never trust client precision */
  }
  if (body.currency !== undefined) {
    if (!['EGP', 'SAR', 'USD'].includes(String(body.currency))) throw new AppError(400, 'العملة غير مدعومة');
    payload.currency = body.currency;
  }
  if (body.department !== undefined) {
    payload.department = body.department === '' || body.department === null ? undefined : String(body.department);
  }
  return payload;
}

export const listServices = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { q, code, category, department, active } = req.query;
    const query: Record<string, unknown> = {};
    if (code && String(code).trim()) query.code = String(code).trim().toUpperCase();
    else if (q && String(q).trim()) {
      const term = String(q).trim();
      query.$or = [{ code: { $regex: escapeRegexSafe(term), $options: 'i' } }, { name: { $regex: escapeRegexSafe(term), $options: 'i' } }];
    }
    if (category && isCategory(category)) query.category = category;
    if (department) query.department = department;
    /* Default listing shows everything for admins; reception pages filter themselves */
    if (active === 'true') query.active = true;
    if (active === 'false') query.active = false;

    const pageNum = Math.max(Number(req.query.page) || 1, 1);
    const limitNum = Math.min(Math.max(Number(req.query.limit) || 20, 1), 100);
    const skip = (pageNum - 1) * limitNum;

    const [services, total] = await Promise.all([
      Service.find(query)
        .populate('department', 'name')
        .sort({ active: -1, code: 1 })
        .skip(skip)
        .limit(limitNum),
      Service.countDocuments(query),
    ]);

    res.json({
      success: true,
      services,
      pagination: { page: pageNum, limit: limitNum, total, pages: Math.ceil(total / limitNum) },
    });
  } catch (error) {
    next(error);
  }
};

export const getService = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const service = await Service.findById(req.params.id).populate('department', 'name');
    if (!service) {
      res.status(404).json({ message: 'الخدمة غير موجودة' });
      return;
    }
    res.json({ success: true, service });
  } catch (error) {
    next(error);
  }
};

export const createService = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const payload = extractServicePayload(req.body);
    const code = String(req.body.code || '').trim().toUpperCase();
    if (!code) throw new AppError(400, 'كود الخدمة مطلوب');
    if (!payload.name) throw new AppError(400, 'اسم الخدمة مطلوب');
    if (payload.defaultPrice === undefined) throw new AppError(400, 'السعر الافتراضي مطلوب');

    if (payload.department) {
      const dept = await Department.findById(payload.department);
      if (!dept) throw new AppError(400, 'القسم المحدد غير موجود');
    }

    const service = await Service.create({
      ...payload,
      code,
      createdBy: req.user!.id,
      updatedBy: req.user!.id,
    });

    await logAudit(req, {
      action: 'services.create',
      resource: 'Service',
      resourceId: String(service._id),
      metadata: { code: service.code, name: service.name, defaultPrice: service.defaultPrice },
    });

    res.status(201).json({ success: true, service });
  } catch (error) {
    next(error);
  }
};

export const updateService = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const service = await Service.findById(req.params.id);
    if (!service) {
      res.status(404).json({ message: 'الخدمة غير موجودة' });
      return;
    }

    const payload = extractServicePayload(req.body);
    if (payload.department) {
      const dept = await Department.findById(payload.department);
      if (!dept) throw new AppError(400, 'القسم المحدد غير موجود');
    }
    Object.assign(service, payload);
    service.updatedBy = new mongoose.Types.ObjectId(req.user!.id);
    await service.save();

    await logAudit(req, {
      action: 'services.update',
      resource: 'Service',
      resourceId: String(service._id),
      metadata: { code: service.code, changes: Object.keys(payload) },
    });

    res.json({ success: true, service });
  } catch (error) {
    next(error);
  }
};

export const setServiceStatus = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { active } = req.body as { active?: boolean };
    if (typeof active !== 'boolean') throw new AppError(400, 'قيمة التفعيل مطلوبة كـ boolean');

    const service = await Service.findById(req.params.id);
    if (!service) {
      res.status(404).json({ message: 'الخدمة غير موجودة' });
      return;
    }

    /* Deactivating is always allowed — historical invoices keep snapshots.
       Re-activation allowed too. */
    service.active = active;
    service.updatedBy = new mongoose.Types.ObjectId(req.user!.id);
    await service.save();

    await logAudit(req, {
      action: active ? 'services.activate' : 'services.deactivate',
      resource: 'Service',
      resourceId: String(service._id),
      metadata: { code: service.code },
    });

    res.json({ success: true, service });
  } catch (error) {
    next(error);
  }
};

export const deleteService = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const service = await Service.findById(req.params.id);
    if (!service) {
      res.status(404).json({ message: 'الخدمة غير موجودة' });
      return;
    }

    const referenced = await Invoice.exists({ 'items.service': service._id });
    if (referenced) {
      throw new AppError(409, 'لا يمكن حذف خدمة مستخدمة في فواتير — قم بإلغاء تفعيلها بدلاً من ذلك');
    }

    await service.deleteOne();
    await logAudit(req, {
      action: 'services.delete',
      resource: 'Service',
      resourceId: String(service._id),
      metadata: { code: service.code },
    });

    res.json({ success: true, message: 'تم حذف الخدمة' });
  } catch (error) {
    next(error);
  }
};

/* ============ PHASE 5 — clinical catalog (price-free) ============ */

/**
 * Doctor-facing catalog for performed-service selection.
 * HARD RULE (§16/§30): doctors never see prices. The DTO omits
 * defaultPrice/currency entirely — not merely hidden client-side.
 */
export const getServiceCatalog = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { q, category } = req.query;
    const query: Record<string, unknown> = { active: true };
    if (category && isCategory(category)) query.category = category;
    if (q && String(q).trim()) {
      const term = String(q).trim();
      query.$or = [{ code: { $regex: escapeRegexSafe(term), $options: 'i' } }, { name: { $regex: escapeRegexSafe(term), $options: 'i' } }];
    }

    const services = await Service.find(query)
      .select('code name category department')
      .populate('department', 'name')
      .sort({ category: 1, code: 1 })
      .limit(200);

    res.json({
      success: true,
      services: services.map((s) => ({
        _id: s._id,
        code: s.code,
        name: s.name,
        category: s.category,
        department: s.department,
      })),
    });
  } catch (error) {
    next(error);
  }
};
