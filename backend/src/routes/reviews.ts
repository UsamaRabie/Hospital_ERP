import { Router } from 'express';
import {
  createReview,
  getDoctorReviews,
  respondToReview,
  deleteReview,
} from '../controllers/reviewController';
import { protect, authorize } from '../middleware/auth';

const router = Router();

router.post('/', protect, authorize('patient'), createReview);
router.get('/doctor/:doctorId', getDoctorReviews);
router.put('/:id/respond', protect, authorize('doctor'), respondToReview);
router.delete('/:id', protect, authorize('hospital_admin', 'patient'), deleteReview);

export default router;
