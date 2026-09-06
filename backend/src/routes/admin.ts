import { Router } from 'express';
import {
  getDashboardStats,
  manageDoctors,
  toggleUserStatus,
  getPatients,
  getAllReviews,
  getAllUsers,
  getAdminAnalytics,
  getSystemSettings,
  updateSystemSettings,
} from '../controllers/adminController';
import { protect, authorize, requirePermission } from '../middleware/auth';
import { PERMISSIONS } from '../constants/permissions';
import { logAudit } from '../services/auditService';

const router = Router();

/* Legacy platform-admin surface — now permission-guarded.
   NOTE: doctor verification/self-registration workflow is retired;
   doctors are provisioned via /api/doctors-admin */

router.get('/dashboard', protect, authorize('hospital_admin'), getDashboardStats);
router.get('/doctors', protect, requirePermission(PERMISSIONS.DOCTORS_VIEW), manageDoctors);

router.put(
  '/users/:id/toggle-status',
  protect,
  requirePermission(PERMISSIONS.USERS_MANAGE),
  async (req, res, next) => {
    try {
      await logAudit(req as any, {
        action: req.body?.action || 'users.toggle_status',
        resource: 'User',
        resourceId: req.params.id,
      });
    } catch (e) {
      /* non-blocking */
    }
    next();
  },
  toggleUserStatus
);
router.get('/patients', protect, requirePermission(PERMISSIONS.PATIENTS_VIEW), getPatients);
router.get('/reviews', protect, authorize('hospital_admin'), getAllReviews);
router.get('/users', protect, requirePermission(PERMISSIONS.USERS_MANAGE), getAllUsers);
router.get('/analytics', protect, authorize('hospital_admin'), getAdminAnalytics);
router.get('/settings', protect, requirePermission(PERMISSIONS.HOSPITAL_SETTINGS_MANAGE), getSystemSettings);
router.put('/settings', protect, requirePermission(PERMISSIONS.HOSPITAL_SETTINGS_MANAGE), updateSystemSettings);

export default router;
