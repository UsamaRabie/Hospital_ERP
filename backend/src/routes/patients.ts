import { Router } from 'express';
import {
  getMyProfile,
  updateMyProfile,
  getFamilyMembers,
  addFamilyMember,
  updateFamilyMember,
  deleteFamilyMember,
  getMedicalHistory,
  addMedicalHistory,
  getLabResults,
  addLabResult,
  uploadLabResultFile,
  deleteLabResult,
  getChronicDiseases,
  addChronicDisease,
  getFavorites,
  toggleFavorite,
  getSharedPatientData,
  getPatientFullHistoryForDoctor,
  getMyTreatments,
} from '../controllers/patientController';
import { protect, authorize, requirePermission } from '../middleware/auth';
import { PERMISSIONS } from '../constants/permissions';
import { uploadLabFile } from '../middleware/upload';

const router = Router();

router.get('/profile', protect, requirePermission(PERMISSIONS.PORTAL_RECORDS), getMyProfile);
router.put('/profile', protect, requirePermission(PERMISSIONS.PORTAL_RECORDS), updateMyProfile);

router.get('/family', protect, requirePermission(PERMISSIONS.PORTAL_RECORDS), getFamilyMembers);
router.post('/family', protect, requirePermission(PERMISSIONS.PORTAL_RECORDS), addFamilyMember);
router.put('/family/:memberId', protect, requirePermission(PERMISSIONS.PORTAL_RECORDS), updateFamilyMember);
router.delete('/family/:memberId', protect, requirePermission(PERMISSIONS.PORTAL_RECORDS), deleteFamilyMember);

router.get('/medical-history', protect, requirePermission(PERMISSIONS.PORTAL_RECORDS), getMedicalHistory);
router.post('/medical-history', protect, authorize('patient', 'doctor'), addMedicalHistory);

router.get('/lab-results', protect, requirePermission(PERMISSIONS.PORTAL_RESULTS), getLabResults);
router.post('/lab-results', protect, requirePermission(PERMISSIONS.PORTAL_RESULTS), addLabResult);
router.post('/lab-results/upload', protect, requirePermission(PERMISSIONS.PORTAL_RESULTS), uploadLabFile, uploadLabResultFile);
router.delete('/lab-results/:id', protect, requirePermission(PERMISSIONS.PORTAL_RESULTS), deleteLabResult);

router.get('/chronic-diseases', protect, requirePermission(PERMISSIONS.PORTAL_RECORDS), getChronicDiseases);
router.post('/chronic-diseases', protect, requirePermission(PERMISSIONS.PORTAL_RECORDS), addChronicDisease);

router.get('/favorites', protect, requirePermission(PERMISSIONS.PORTAL_RECORDS), getFavorites);
router.get('/treatments', protect, requirePermission(PERMISSIONS.PORTAL_RECORDS), getMyTreatments);
router.post('/favorites/:doctorId', protect, requirePermission(PERMISSIONS.PORTAL_RECORDS), toggleFavorite);

router.get('/:patientId/shared', protect, authorize('doctor'), getSharedPatientData);
router.get('/:patientId/full-history', protect, authorize('doctor'), getPatientFullHistoryForDoctor);

export default router;
