import { Router } from 'express';
import {
  getDoctorsAdmin,
  createDoctor,
  updateDoctor,
  setDoctorStatus,
  getDoctorSchedule,
  upsertDoctorSchedule,
  getLeaveList,
  createLeave,
  cancelLeave,
} from '../controllers/doctorAdminController';
import { protect, requireAnyPermission, requirePermission } from '../middleware/auth';
import { PERMISSIONS } from '../constants/permissions';

const router = Router();

router.use(protect);

/* NOTE: static paths must be declared before parameterized ones */

/* Doctor management (hospital admin) */
/* Read is DOCTORS_VIEW too: the front desk and the ward list doctors without
   creating them, and /admin/doctors + /admin/schedules already allow those roles. */
router.get(
  '/',
  requireAnyPermission(PERMISSIONS.DOCTORS_CREATE, PERMISSIONS.EMPLOYEES_VIEW, PERMISSIONS.DOCTORS_VIEW),
  getDoctorsAdmin
);
router.post('/', requirePermission(PERMISSIONS.DOCTORS_CREATE), createDoctor);
router.put('/:id', requirePermission(PERMISSIONS.DOCTORS_UPDATE), updateDoctor);
router.patch('/:id/status', requirePermission(PERMISSIONS.DOCTORS_DEACTIVATE), setDoctorStatus);

/* Leave management (static before dynamic) */
router.get('/leaves', requireAnyPermission(PERMISSIONS.DOCTORS_LEAVE_MANAGE, PERMISSIONS.APPOINTMENTS_VIEW), getLeaveList);
router.post('/leaves', requirePermission(PERMISSIONS.DOCTORS_LEAVE_MANAGE), createLeave);
router.delete('/leaves/:id', requirePermission(PERMISSIONS.DOCTORS_LEAVE_MANAGE), cancelLeave);

/* Schedule management */
router.get('/:doctorId/schedule', requireAnyPermission(PERMISSIONS.DOCTORS_SCHEDULE_MANAGE, PERMISSIONS.APPOINTMENTS_VIEW), getDoctorSchedule);
router.put('/:doctorId/schedule', requirePermission(PERMISSIONS.DOCTORS_SCHEDULE_MANAGE), upsertDoctorSchedule);

export default router;
