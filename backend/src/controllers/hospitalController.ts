import { Response, NextFunction } from 'express';
import Department from '../models/Department';
import Specialty from '../models/Specialty';
import Branch from '../models/Branch';
import HospitalSettings from '../models/HospitalSettings';
import { AuthRequest } from '../types';
import { PERMISSIONS } from '../constants/permissions';
import { logAudit } from '../services/auditService';
import { invalidateHospitalBranding } from '../services/hospitalBranding';

/* ============ DEPARTMENTS ============ */

export const getDepartments = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const includeInactive = req.user?.permissions?.includes(PERMISSIONS.DEPARTMENTS_MANAGE);
    const query: any = {};
    if (!includeInactive || req.query.active === 'true') query.isActive = true;

    const departments = await Department.find(query)
      .populate('branch', 'name')
      .sort({ order: 1, name: 1 });
    res.json({ success: true, departments });
  } catch (error) {
    next(error);
  }
};

export const createDepartment = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    /* Whitelist fields and validate refs — never create() from raw body */
    const allowed = ['name', 'nameEn', 'description', 'branch', 'head', 'icon', 'order', 'isActive'];
    const payload: any = {};
    for (const key of allowed) if (req.body[key] !== undefined) payload[key] = req.body[key];
    if (!payload.name) {
      res.status(400).json({ message: 'اسم القسم مطلوب' });
      return;
    }
    if (payload.branch && !(await Branch.findById(payload.branch))) {
      res.status(400).json({ message: 'الفرع المحدد غير موجود' });
      return;
    }
    const department = await Department.create(payload);
    await logAudit(req, { action: 'departments.create', resource: 'Department', resourceId: department._id.toString(), metadata: { name: department.name } });
    res.status(201).json({ success: true, department });
  } catch (error) {
    next(error);
  }
};

export const updateDepartment = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const allowed = ['name', 'nameEn', 'description', 'branch', 'head', 'icon', 'order', 'isActive'];
    const updates: any = {};
    for (const key of allowed) if (req.body[key] !== undefined) updates[key] = req.body[key];
    if (updates.branch && !(await Branch.findById(updates.branch))) {
      res.status(400).json({ message: 'الفرع المحدد غير موجود' });
      return;
    }
    const department = await Department.findByIdAndUpdate(req.params.id, updates, { new: true, runValidators: true });
    if (!department) {
      res.status(404).json({ message: 'القسم غير موجود' });
      return;
    }
    await logAudit(req, { action: 'departments.update', resource: 'Department', resourceId: department._id.toString(), metadata: updates });
    res.json({ success: true, department });
  } catch (error) {
    next(error);
  }
};

export const deleteDepartment = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    // Soft delete to preserve historical references
    const department = await Department.findByIdAndUpdate(req.params.id, { isActive: false }, { new: true });
    if (!department) {
      res.status(404).json({ message: 'القسم غير موجود' });
      return;
    }
    await logAudit(req, { action: 'departments.deactivate', resource: 'Department', resourceId: department._id.toString() });
    res.json({ success: true, message: 'تم تعطيل القسم' });
  } catch (error) {
    next(error);
  }
};

/* ============ SPECIALTIES ============ */

export const getSpecialties = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const query: any = {};
    if (req.query.department) query.department = req.query.department;
    if (req.query.active !== 'all') query.isActive = true;

    const specialties = await Specialty.find(query)
      .populate('department', 'name')
      .sort({ order: 1, name: 1 });
    res.json({ success: true, specialties });
  } catch (error) {
    next(error);
  }
};

export const createSpecialty = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const allowed = ['name', 'nameEn', 'description', 'department', 'order', 'isActive'];
    const payload: any = {};
    for (const key of allowed) if (req.body[key] !== undefined) payload[key] = req.body[key];
    if (!payload.name) {
      res.status(400).json({ message: 'اسم التخصص مطلوب' });
      return;
    }
    if (payload.department && !(await Department.findById(payload.department))) {
      res.status(400).json({ message: 'القسم المحدد غير موجود' });
      return;
    }
    const specialty = await Specialty.create(payload);
    await logAudit(req, { action: 'specialties.create', resource: 'Specialty', resourceId: specialty._id.toString(), metadata: { name: specialty.name } });
    res.status(201).json({ success: true, specialty });
  } catch (error) {
    next(error);
  }
};

export const updateSpecialty = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const allowed = ['name', 'nameEn', 'description', 'department', 'order', 'isActive'];
    const updates: any = {};
    for (const key of allowed) if (req.body[key] !== undefined) updates[key] = req.body[key];
    if (updates.department && !(await Department.findById(updates.department))) {
      res.status(400).json({ message: 'القسم المحدد غير موجود' });
      return;
    }
    const specialty = await Specialty.findByIdAndUpdate(req.params.id, updates, { new: true, runValidators: true });
    if (!specialty) {
      res.status(404).json({ message: 'التخصص غير موجود' });
      return;
    }
    await logAudit(req, { action: 'specialties.update', resource: 'Specialty', resourceId: specialty._id.toString() });
    res.json({ success: true, specialty });
  } catch (error) {
    next(error);
  }
};

export const deleteSpecialty = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const specialty = await Specialty.findByIdAndUpdate(req.params.id, { isActive: false }, { new: true });
    if (!specialty) {
      res.status(404).json({ message: 'التخصص غير موجود' });
      return;
    }
    await logAudit(req, { action: 'specialties.deactivate', resource: 'Specialty', resourceId: specialty._id.toString() });
    res.json({ success: true, message: 'تم تعطيل التخصص' });
  } catch (error) {
    next(error);
  }
};

/* ============ BRANCHES ============ */

export const getBranches = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const query: any = {};
    if (!req.user?.permissions?.includes(PERMISSIONS.BRANCHES_MANAGE)) query.isActive = true;
    const branches = await Branch.find(query).sort({ isMain: -1, name: 1 });
    res.json({ success: true, branches });
  } catch (error) {
    next(error);
  }
};

export const createBranch = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const allowed = ['name', 'nameEn', 'code', 'phone', 'address', 'city', 'isMain', 'isActive'];
    const payload: any = {};
    for (const key of allowed) if (req.body[key] !== undefined) payload[key] = req.body[key];
    if (!payload.name) {
      res.status(400).json({ message: 'اسم الفرع مطلوب' });
      return;
    }
    const branch = await Branch.create(payload);
    await logAudit(req, { action: 'branches.create', resource: 'Branch', resourceId: branch._id.toString(), metadata: { name: branch.name } });
    res.status(201).json({ success: true, branch });
  } catch (error) {
    next(error);
  }
};

export const updateBranch = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const allowed = ['name', 'nameEn', 'code', 'phone', 'address', 'city', 'isMain', 'isActive'];
    const updates: any = {};
    for (const key of allowed) if (req.body[key] !== undefined) updates[key] = req.body[key];
    const branch = await Branch.findByIdAndUpdate(req.params.id, updates, { new: true, runValidators: true });
    if (!branch) {
      res.status(404).json({ message: 'الفرع غير موجود' });
      return;
    }
    await logAudit(req, { action: 'branches.update', resource: 'Branch', resourceId: branch._id.toString() });
    res.json({ success: true, branch });
  } catch (error) {
    next(error);
  }
};

export const deleteBranch = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const branch = await Branch.findById(req.params.id);
    if (!branch) {
      res.status(404).json({ message: 'الفرع غير موجود' });
      return;
    }
    if (branch.isMain) {
      res.status(400).json({ message: 'لا يمكن تعطيل الفرع الرئيسي' });
      return;
    }
    branch.isActive = false;
    await branch.save();
    await logAudit(req, { action: 'branches.deactivate', resource: 'Branch', resourceId: branch._id.toString() });
    res.json({ success: true, message: 'تم تعطيل الفرع' });
  } catch (error) {
    next(error);
  }
};

/* ============ HOSPITAL SETTINGS ============ */

/** Public-safe subset — no auth required */
export const getPublicHospitalInfo = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const settings = await HospitalSettings.getSingleton();
    res.json({
      success: true,
      hospital: {
        name: settings.name,
        nameEn: settings.nameEn,
        logo: settings.logo,
        phone: settings.phone,
        phoneSecondary: settings.phoneSecondary,
        email: settings.email,
        website: settings.website,
        address: settings.address,
        city: settings.city,
        workingHours: settings.workingHours,
        timezone: settings.timezone,
        currency: settings.currency,
        publicInfo: settings.publicInfo,
      },
    });
  } catch (error) {
    next(error);
  }
};

export const getHospitalSettings = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const settings = await HospitalSettings.getSingleton();
    res.json({ success: true, settings });
  } catch (error) {
    next(error);
  }
};

export const updateHospitalSettings = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const settings = await HospitalSettings.getSingleton();
    const allowed = [
      'name',
      'nameEn',
      'logo',
      'phone',
      'phoneSecondary',
      'email',
      'website',
      'address',
      'city',
      'country',
      'taxNumber',
      'workingHours',
      'defaultSlotDuration',
      'bookingLeadTimeMinutes',
      'cancellationWindowHours',
      'rescheduleWindowHours',
      'timezone',
      'currency',
      'notificationSettings',
      'publicInfo',
    ];
    for (const key of allowed) {
      if (req.body[key] !== undefined) (settings as any)[key] = req.body[key];
    }
    settings.updatedBy = req.user?.id as any;
    await settings.save();
    /* The name is printed app-wide and on receipts: drop the cached value so the
       next read already shows the new one. */
    invalidateHospitalBranding();
    await logAudit(req, { action: 'hospital.settings_update', resource: 'HospitalSettings', resourceId: settings._id.toString() });
    res.json({ success: true, settings });
  } catch (error) {
    next(error);
  }
};
