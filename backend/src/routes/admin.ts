import { Router } from 'express';
import {
  getDashboardStats,
  manageDoctors,
  toggleUserStatus,
  getPatients,
  getAllUsers,
  createUser,
  getAdminAnalytics,
  getSystemSettings,
  updateSystemSettings,
} from '../controllers/adminController';
import { protect, authorize, requirePermission } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { body } from 'express-validator';
import { PERMISSIONS } from '../constants/permissions';
import { STAFF_ACCOUNT_ROLES } from '../services/staffAccountService';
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
    } catch {
      /* non-blocking */
    }
    next();
  },
  toggleUserStatus
);
router.get('/patients', protect, requirePermission(PERMISSIONS.PATIENTS_VIEW), getPatients);
router.get('/users', protect, requirePermission(PERMISSIONS.USERS_MANAGE), getAllUsers);

/* Create a login for any staff role (patients register themselves).
   The role list is closed: no arbitrary role value reaches the User model. */
router.post(
  '/users',
  protect,
  requirePermission(PERMISSIONS.USERS_MANAGE),
  validate([
    body('name').isString().trim().isLength({ min: 2, max: 100 }).withMessage('اسم المستخدم مطلوب (حرفان على الأقل)'),
    body('email').isString().trim().isEmail().withMessage('يرجى إدخال بريد إلكتروني صحيح'),
    body('password').isString().isLength({ min: 6, max: 72 }).withMessage('كلمة المرور يجب أن تكون 6 أحرف على الأقل'),
    body('role').isString().isIn(STAFF_ACCOUNT_ROLES as unknown as string[]).withMessage('الدور المحدد غير صالح'),
    body('phone').optional({ values: 'falsy' }).isString().trim().isLength({ max: 30 }),
  ]),
  createUser
);
router.get('/analytics', protect, authorize('hospital_admin'), getAdminAnalytics);
router.get('/settings', protect, requirePermission(PERMISSIONS.HOSPITAL_SETTINGS_MANAGE), getSystemSettings);
router.put('/settings', protect, requirePermission(PERMISSIONS.HOSPITAL_SETTINGS_MANAGE), updateSystemSettings);

export default router;
