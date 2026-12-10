import { Router } from 'express';
import {
  getDoctors,
  getDoctorById,
  getMyDoctorProfile,
  updateDoctorProfile,
  getDoctorAppointments,
  getDoctorWeeklyView,
  getDoctorStats,
  smartSearch,
} from '../controllers/doctorController';
import { protect, authorize } from '../middleware/auth';
import { uploadSingleImage } from '../middleware/upload';
import { rateLimiters } from '../middleware/rateLimiter';

const router = Router();

/* Public directory (browsing requires no auth) */
router.get('/', getDoctors);
router.get('/smart-search', rateLimiters.smartSearch, smartSearch);

/* Doctor self-service — schedule/working-hours management is admin-only
   (handled via /api/doctors-admin/:doctorId/schedule) */
router.get('/me', protect, authorize('doctor'), getMyDoctorProfile);
router.get('/weekly-view', protect, authorize('doctor'), getDoctorWeeklyView);
router.get('/appointments/list', protect, authorize('doctor'), getDoctorAppointments);
router.get('/stats/dashboard', protect, authorize('doctor'), getDoctorStats);

/* Profile edits that remain doctor-owned (clinical/professional info only).
   workingHours/slotDuration are intentionally NOT editable here anymore. */
router.put('/profile', protect, authorize('doctor'), uploadSingleImage, updateDoctorProfile);

/* Keep literal self-service paths ahead of the public id route. */
router.get('/:id', getDoctorById);

export default router;
