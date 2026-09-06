import { Router } from 'express';
import {
  searchPatients,
  getPatientByIdStaff,
  createPatientByReception,
  updatePatientByStaff,
} from '../controllers/patientAdminController';
import { protect, requirePermission } from '../middleware/auth';
import { PERMISSIONS } from '../constants/permissions';

const router = Router();

router.use(protect);

router.get('/', requirePermission(PERMISSIONS.PATIENTS_VIEW), searchPatients);
router.post('/', requirePermission(PERMISSIONS.PATIENTS_CREATE), createPatientByReception);
router.get('/:id', requirePermission(PERMISSIONS.PATIENTS_VIEW), getPatientByIdStaff);
router.put('/:id', requirePermission(PERMISSIONS.PATIENTS_UPDATE), updatePatientByStaff);

export default router;
