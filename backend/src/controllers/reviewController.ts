import { Response, NextFunction } from 'express';
import Review from '../models/Review';
import Doctor from '../models/Doctor';
import Patient from '../models/Patient';
import Appointment from '../models/Appointment';
import Notification from '../models/Notification';
import { AuthRequest } from '../types';
import { emitNotification } from '../utils/socket';

export const createReview = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { doctorId, appointmentId, rating, comment, familyMemberName, familyMemberRelation } = req.body;

    const patient = await Patient.findOne({ user: req.user?.id });
    if (!patient) {
      res.status(404).json({ message: 'المريض غير موجود' });
      return;
    }

    const existingReview = await Review.findOne({
      patient: patient._id,
      doctor: doctorId,
      ...(familyMemberName ? { familyMemberName } : { familyMemberName: { $exists: false } }),
    });
    if (existingReview) {
      res.status(400).json({ message: familyMemberName ? `لقد قمت بتقييم هذا الطبيب عن ${familyMemberName} مسبقاً` : 'لقد قمت بتقييم هذا الطبيب مسبقاً' });
      return;
    }

    const hasCompletedAppointment = await Appointment.findOne({
      patient: patient._id,
      doctor: doctorId,
      status: 'completed',
      ...(familyMemberName ? { familyMemberName } : { familyMemberName: { $exists: false } }),
    });

    if (!hasCompletedAppointment) {
      res.status(400).json({ message: 'يجب حجز موعد وإتمام الكشف قبل تقييم الطبيب' });
      return;
    }

    const reviewData: any = {
      doctor: doctorId,
      patient: patient._id,
      rating,
      comment,
    };

    if (familyMemberName) {
      reviewData.familyMemberName = familyMemberName;
      reviewData.familyMemberRelation = familyMemberRelation;
    }

    if (appointmentId) {
      reviewData.appointment = appointmentId;
    }

    const review = await Review.create(reviewData);

    const reviews = await Review.find({ doctor: doctorId });
    const avgRating = reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length;

    await Doctor.findByIdAndUpdate(doctorId, {
      rating: Math.round(avgRating * 10) / 10,
      totalReviews: reviews.length,
    });

    const doctor = await Doctor.findById(doctorId);
    if (doctor) {
      const reviewNotif = await Notification.create({
        user: doctor.user,
        title: 'تقييم جديد',
        message: `حصلت على تقييم ${rating} نجوم من مريض`,
        type: 'review',
        relatedId: review._id.toString(),
      });
      emitNotification(doctor.user.toString(), reviewNotif);
    }

    res.status(201).json({ success: true, review });
  } catch (error) {
    next(error);
  }
};

export const getDoctorReviews = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { page = '1', limit = '10' } = req.query;
    const pageNum = Number(page);
    const limitNum = Number(limit);

    const reviews = await Review.find({ doctor: req.params.doctorId })
      .populate({
        path: 'patient',
        populate: { path: 'user', select: 'name avatar' },
      })
      .sort({ createdAt: -1 })
      .skip((pageNum - 1) * limitNum)
      .limit(limitNum);

    const total = await Review.countDocuments({ doctor: req.params.doctorId });

    res.json({
      success: true,
      reviews,
      pagination: { page: pageNum, limit: limitNum, total, pages: Math.ceil(total / limitNum) },
    });
  } catch (error) {
    next(error);
  }
};

export const respondToReview = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const doctor = await Doctor.findOne({ user: req.user?.id });
    if (!doctor) {
      res.status(404).json({ message: 'الطبيب غير موجود' });
      return;
    }

    const review = await Review.findById(req.params.id);
    if (!review) {
      res.status(404).json({ message: 'التقييم غير موجود' });
      return;
    }

    if (review.doctor.toString() !== doctor._id.toString()) {
      res.status(403).json({ message: 'ليس لديك صلاحية للرد على هذا التقييم' });
      return;
    }

    review.doctorResponse = req.body.response;
    await review.save();

    res.json({ success: true, review });
  } catch (error) {
    next(error);
  }
};

export const deleteReview = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const review = await Review.findById(req.params.id);
    if (!review) {
      res.status(404).json({ message: 'التقييم غير موجود' });
      return;
    }

    /* Patients may delete only their own reviews; admins any */
    if (req.user?.role === 'patient') {
      const patient = await Patient.findOne({ user: req.user.id });
      if (!patient || String(review.patient) !== String(patient._id)) {
        res.status(403).json({ message: 'لا يمكنك حذف هذا التقييم' });
        return;
      }
    }

    await review.deleteOne();

    const reviews = await Review.find({ doctor: review.doctor });
    const avgRating = reviews.length > 0
      ? reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length
      : 0;

    await Doctor.findByIdAndUpdate(review.doctor, {
      rating: Math.round(avgRating * 10) / 10,
      totalReviews: reviews.length,
    });

    res.json({ success: true, message: 'تم حذف التقييم بنجاح' });
  } catch (error) {
    next(error);
  }
};
