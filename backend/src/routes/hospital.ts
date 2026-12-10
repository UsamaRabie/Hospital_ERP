import { Router } from 'express';
import {
  getDepartments,
  createDepartment,
  updateDepartment,
  deleteDepartment,
  getSpecialties,
  createSpecialty,
  updateSpecialty,
  deleteSpecialty,
  getBranches,
  createBranch,
  updateBranch,
  deleteBranch,
  getPublicHospitalInfo,
  getHospitalSettings,
  updateHospitalSettings,
} from '../controllers/hospitalController';
import { protect, requirePermission } from '../middleware/auth';
import { PERMISSIONS } from '../constants/permissions';

const router = Router();

/* Public hospital info + structure browsing (no auth) */
router.get('/public/info', getPublicHospitalInfo);
router.get('/public/departments', getDepartments as any);
router.get('/public/specialties', getSpecialties as any);

/* Departments */
router.get('/departments', protect, requirePermission(PERMISSIONS.HOSPITAL_STRUCTURE_VIEW), getDepartments);
router.post('/departments', protect, requirePermission(PERMISSIONS.DEPARTMENTS_MANAGE), createDepartment);
router.put('/departments/:id', protect, requirePermission(PERMISSIONS.DEPARTMENTS_MANAGE), updateDepartment);
router.delete('/departments/:id', protect, requirePermission(PERMISSIONS.DEPARTMENTS_MANAGE), deleteDepartment);

/* Specialties */
router.get('/specialties', protect, requirePermission(PERMISSIONS.HOSPITAL_STRUCTURE_VIEW), getSpecialties);
router.post('/specialties', protect, requirePermission(PERMISSIONS.SPECIALTIES_MANAGE), createSpecialty);
router.put('/specialties/:id', protect, requirePermission(PERMISSIONS.SPECIALTIES_MANAGE), updateSpecialty);
router.delete('/specialties/:id', protect, requirePermission(PERMISSIONS.SPECIALTIES_MANAGE), deleteSpecialty);

/* Branches */
router.get('/branches', protect, requirePermission(PERMISSIONS.HOSPITAL_STRUCTURE_VIEW), getBranches);
router.post('/branches', protect, requirePermission(PERMISSIONS.BRANCHES_MANAGE), createBranch);
router.put('/branches/:id', protect, requirePermission(PERMISSIONS.BRANCHES_MANAGE), updateBranch);
router.delete('/branches/:id', protect, requirePermission(PERMISSIONS.BRANCHES_MANAGE), deleteBranch);

/* Settings */
router.get('/settings', protect, requireAnySettingsRead(), getHospitalSettings as any);
router.put('/settings', protect, requirePermission(PERMISSIONS.HOSPITAL_SETTINGS_MANAGE), updateHospitalSettings);

function requireAnySettingsRead() {
  return (req: any, res: any, next: any) => {
    const perms = req.user?.permissions || [];
    if (perms.includes(PERMISSIONS.HOSPITAL_SETTINGS_MANAGE)) {
      return next();
    }
    res.status(403).json({ message: 'ليس لديك الصلاحية لعرض إعدادات المستشفى' });
  };
}

export default router;
