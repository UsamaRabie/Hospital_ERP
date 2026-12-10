import { Response, NextFunction } from 'express';
import Appointment from '../models/Appointment';
import Doctor from '../models/Doctor';
import Patient from '../models/Patient';
import Review from '../models/Review';
import User from '../models/User';
import Visit from '../models/Visit';
import { getConsultationPrice } from '../services/pricingService';
import { AuthRequest, AppointmentStatus } from '../types';
import { sendEmail } from '../config/nodemailer';
import { formatArabicDate } from '../utils/helpers';
import { emitNotification, getIO } from '../utils/socket';
import { logger } from '../utils/logger';
import {
  appointmentConfirmationEmail,
  appointmentCancelledEmail,
} from '../utils/emailTemplates';
import {
  sendAppointmentBookedMessage,
  sendQueueUpdateMessage,
  sendTreatmentMessage,
  sendAppointmentCompletedMessage,
} from '../utils/telegramBot';
import {
  getDayAvailability,
  getRangeAvailability,
  createAppointmentInSlot,
  SlotUnavailableError,
  normalizeDate,
  recalculateQueueNumbers,
} from '../services/appointmentEngine';
import { assertTransition } from '../services/stateMachine';
import { PERMISSIONS } from '../constants/permissions';
import { logAudit } from '../services/auditService';

/* ============ PUBLIC AVAILABILITY ============ */

export const getAvailability = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { doctorId, date } = req.query;
    if (!doctorId || !date) {
      res.status(400).json({ message: 'معرف الطبيب والتاريخ مطلوبان' });
      return;
    }
    const availability = await getDayAvailability(doctorId as string, new Date(date as string));
    res.json({ success: true, availability });
  } catch (error) {
    next(error);
  }
};

export const getRangeAvailabilityEndpoint = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { doctorId, from, days } = req.query;
    if (!doctorId || !from) {
      res.status(400).json({ message: 'معرف الطبيب وتاريخ البداية مطلوبان' });
      return;
    }
    const range = await getRangeAvailability(doctorId as string, new Date(from as string), Math.min(Number(days) || 14, 60));
    res.json({ success: true, days: range });
  } catch (error) {
    next(error);
  }
};

/* ============ ONLINE BOOKING (PATIENT) ============ */

export const bookAppointment = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { doctorId, date, startTime, reason, familyMemberId, familyMemberName, familyMemberRelation } = req.body;

    if (!doctorId || !date || !startTime) {
      res.status(400).json({ message: 'الطبيب والتاريخ والوقت مطلوبة' });
      return;
    }

    const patient = await Patient.findOne({ user: req.user?.id });
    if (!patient) {
      res.status(404).json({ message: 'ملف المريض غير موجود' });
      return;
    }

    const doctor = await Doctor.findById(doctorId).populate('user', 'name email');
    if (!doctor || !doctor.isApproved || ['terminated', 'suspended'].includes(doctor.employmentStatus)) {
      res.status(404).json({ message: 'الطبيب غير متاح حالياً' });
      return;
    }

    const appointment = await createAppointmentInSlot({
      doctorId,
      patientId: patient._id.toString(),
      date,
      startTime,
      familyMemberId,
      familyMemberName,
      familyMemberRelation,
      reason,
      source: 'online',
      createdBy: req.user?.id,
      amount: await getConsultationPrice(),
      department: doctor.department?.toString(),
      specialty: doctor.specialtyRef?.toString(),
      branch: doctor.branch?.toString(),
    });

    // Notifications (preserved from original flow)
    const populated = await Appointment.findById(appointment._id)
      .populate({ path: 'doctor', populate: { path: 'user', select: 'name' } })
      .populate({ path: 'patient', populate: { path: 'user', select: 'name telegramChatId' } });

    const doctorUser = (populated?.doctor as any)?.user;
    const patientUser = (populated?.patient as any)?.user;
    const formattedDate = formatArabicDate(new Date(appointment.date));
    const doctorName = doctorUser?.name || '';
    const patientName = patientUser?.name || '';

    const NotificationModel = (await import('../models/Notification')).default;

    if (doctorUser?._id) {
      const notif1 = await NotificationModel.create({
        user: doctorUser._id,
        title: 'طلب موعد جديد',
        message: `لديك طلب موعد جديد من ${patientName} في ${formattedDate}`,
        type: 'appointment',
        relatedId: String(appointment._id),
      });
      emitNotification(doctorUser._id.toString(), notif1);
    }

    if (patientUser?._id && patientUser.telegramChatId) {
      sendAppointmentBookedMessage(patientUser.telegramChatId, populated!, doctorName, patientName);
    }

    res.status(201).json({ success: true, appointment });
  } catch (error) {
    if (error instanceof SlotUnavailableError) {
      res.status(error.statusCode).json({ message: error.message });
      return;
    }
    next(error);
  }
};

/* ============ RECEPTION BOOKING (WALK-IN / PHONE) ============ */

export const createReceptionAppointment = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const {
      patientId,
      doctorId,
      date,
      startTime,
      reason,
      familyMemberId,
      familyMemberName,
      familyMemberRelation,
      autoConfirm,
    } = req.body;

    if (!patientId || !doctorId || !date || !startTime) {
      res.status(400).json({ message: 'المريض والطبيب والتاريخ والوقت مطلوبة' });
      return;
    }

    const patient = await Patient.findById(patientId);
    if (!patient) {
      res.status(404).json({ message: 'المريض غير موجود' });
      return;
    }

    const doctor = await Doctor.findById(doctorId);
    if (!doctor || !doctor.isApproved || ['terminated', 'suspended'].includes(doctor.employmentStatus)) {
      res.status(404).json({ message: 'الطبيب غير متاح حالياً' });
      return;
    }

    const appointment = await createAppointmentInSlot({
      doctorId,
      patientId,
      date,
      startTime,
      reason,
      familyMemberId,
      familyMemberName,
      familyMemberRelation,
      source: 'reception',
      createdBy: req.user?.id,
      amount: await getConsultationPrice(),
      department: doctor.department?.toString(),
      specialty: doctor.specialtyRef?.toString(),
      branch: doctor.branch?.toString(),
      autoConfirm: autoConfirm !== false,
    });

    await logAudit(req, {
      action: 'appointments.create_reception',
      resource: 'Appointment',
      resourceId: String(appointment._id),
      metadata: { patientId, doctorId, date, startTime },
    });

    const NotificationModel = (await import('../models/Notification')).default;
    const populated = await Appointment.findById(appointment._id)
      .populate({ path: 'doctor', populate: { path: 'user', select: 'name' } })
      .populate({ path: 'patient', populate: { path: 'user', select: 'name telegramChatId _id' } });

    const patientUser = (populated?.patient as any)?.user;
    if (patientUser?._id) {
      const notif = await NotificationModel.create({
        user: patientUser._id,
        title: 'تم حجز موعد لك',
        message: `تم حجز موعد لك مع د. ${(populated?.doctor as any)?.user?.name} في ${formatArabicDate(new Date(appointment.date))}`,
        type: 'appointment',
        relatedId: String(appointment._id),
      });
      emitNotification(patientUser._id.toString(), notif);

      if (patientUser.telegramChatId) {
        sendAppointmentBookedMessage(
          patientUser.telegramChatId,
          populated!,
          (populated?.doctor as any)?.user?.name || '',
          patientUser.name || ''
        );
      }
    }

    res.status(201).json({ success: true, appointment });
  } catch (error) {
    if (error instanceof SlotUnavailableError) {
      res.status(error.statusCode).json({ message: error.message });
      return;
    }
    next(error);
  }
};

/* ============ STATE-MACHINE STATUS TRANSITIONS ============ */

export const transitionAppointment = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { id } = req.params;
    const { status, cancellationReason } = req.body;
    const target = status as AppointmentStatus;

    const appointment = await Appointment.findById(id)
      .populate({ path: 'doctor', populate: { path: 'user', select: 'name email' } })
      .populate({ path: 'patient', populate: { path: 'user', select: 'name email phone telegramChatId' } });

    if (!appointment) {
      res.status(404).json({ message: 'الموعد غير موجود' });
      return;
    }

    /* Clinical ownership, not a role check: whoever may run a consultation
       (appointments.consult) may only run it on their own appointments.
       Staff who hold appointments.update (reception, admin) keep their
       existing override. */
    const callerPerms: string[] = (req.user?.permissions || []) as string[];
    const clinicalOnly =
      callerPerms.includes(PERMISSIONS.APPOINTMENTS_CONSULT) &&
      !callerPerms.includes(PERMISSIONS.APPOINTMENTS_UPDATE);
    if (
      [AppointmentStatus.IN_CONSULTATION, AppointmentStatus.COMPLETED].includes(target) &&
      clinicalOnly
    ) {
      const treatingDoctor = await Doctor.findOne({ user: req.user?.id }).select('_id');
      if (!treatingDoctor || String(appointment.doctor._id) !== String(treatingDoctor._id)) {
        res.status(403).json({ message: 'لا يمكنك تنفيذ إجراء سريري على موعد طبيب آخر' });
        return;
      }
    }

    assertTransition(req, appointment.status, target);
    const fromStatus = appointment.status;

    const doctorDoc = appointment.doctor as any;
    const patientDoc = appointment.patient as any;
    const doctorUser = doctorDoc?.user;
    const patientUser = patientDoc?.user;
    const formattedDate = formatArabicDate(new Date(appointment.date));
    const timeStr = `${appointment.startTime} - ${appointment.endTime}`;
    const NotificationModel = (await import('../models/Notification')).default;

    switch (target) {
      case AppointmentStatus.CONFIRMED: {
        appointment.status = target;
        if (patientUser?.email) {
          await sendEmail(
            patientUser.email,
            'تأكيد الموعد - Dr. Zone',
            appointmentConfirmationEmail(patientUser.name, doctorUser?.name || '', formattedDate, timeStr)
          ).catch(() => {});
        }
        await NotificationModel.create({
          user: patientUser?._id,
          title: 'تم تأكيد الموعد',
          message: `تم تأكيد موعدك مع د. ${doctorUser?.name}`,
          type: 'appointment',
          relatedId: String(appointment._id),
        }).then((n) => patientUser?._id && emitNotification(String(patientUser._id), n));
        break;
      }

      case AppointmentStatus.REJECTED: {
        appointment.status = target;
        appointment.cancelledBy = req.user?.role;
        appointment.cancellationReason = cancellationReason;
        await NotificationModel.create({
          user: patientUser?._id,
          title: 'تم رفض طلب الموعد',
          message: `تم رفض طلب موعدك مع د. ${doctorUser?.name}${cancellationReason ? ` - السبب: ${cancellationReason}` : ''}`,
          type: 'appointment',
          relatedId: String(appointment._id),
        }).then((n) => patientUser?._id && emitNotification(String(patientUser._id), n));
        break;
      }

      case AppointmentStatus.CANCELLED: {
        appointment.status = target;
        appointment.cancelledBy = req.user?.role;
        appointment.cancellationReason = cancellationReason;

        if (patientUser?.email) {
          await sendEmail(
            patientUser.email,
            'تم إلغاء الموعد - Dr. Zone',
            appointmentCancelledEmail(patientUser.name, doctorUser?.name || '', formattedDate, timeStr)
          ).catch(() => {});
        }
        await notifyCounterparts(NotificationModel, patientUser, doctorUser, appointment, req.user!.role, cancellationReason);
        break;
      }

      case AppointmentStatus.CHECKED_IN: {
        appointment.status = target;
        appointment.checkInTime = new Date();
        if (doctorUser?._id) {
          const notif = await NotificationModel.create({
            user: doctorUser._id,
            title: 'تم تسجيل دخول مريض',
            message: `المريض ${patientUser?.name} سجل الدخول لموعد الساعة ${appointment.startTime}`,
            type: 'appointment',
            relatedId: String(appointment._id),
          });
          emitNotification(doctorUser._id.toString(), notif);
        }
        break;
      }

      case AppointmentStatus.NO_SHOW: {
        appointment.status = target;
        await recalculateQueueNumbers(String(appointment.doctor), appointment.date);
        break;
      }

      case AppointmentStatus.IN_CONSULTATION: {
        appointment.status = target;
        appointment.consultationStartTime = new Date();
        break;
      }

      case AppointmentStatus.COMPLETED: {
        /* Clinical integrity gate (Phase 5): the linked encounter must be
           COMPLETED by the treating doctor — mere existence is no longer
           enough. Direct appointment completion without a finished visit
           would let billing finalize an undocumented encounter. */
        const completedVisit = await Visit.findOne({ appointment: appointment._id }).select('status');
        if (!completedVisit) {
          res.status(409).json({
            message: 'لا يمكن إكمال الموعد قبل توثيق الزيارة الطبية (الشكوى/التشخيص)',
            code: 'VISIT_NOT_DOCUMENTED',
          });
          return;
        }
        if (completedVisit.status !== 'completed') {
          res.status(409).json({
            message: 'الزيارة الطبية لم تُكمل بعد — أكملها من شاشة الزيارة أولاً',
            code: 'VISIT_NOT_COMPLETED',
          });
          return;
        }

        appointment.status = target;
        appointment.completedAt = new Date();

        /* No revenue entry here: income is recognised from the invoice that
           bills this encounter, never from the appointment. */

        // Legacy counters preserved
        const doc = await Doctor.findById(appointment.doctor);
        if (doc) {
          doc.totalPatients = await Appointment.distinct('patient', { doctor: doc._id }).then((p) => p.length);
          doc.totalAppointments += 1;
          await doc.save();
        }

        if (patientUser?.telegramChatId && doctorUser?.name) {
          sendAppointmentCompletedMessage(patientUser.telegramChatId, doctorUser.name, new Date(appointment.date));
        }

        await NotificationModel.create({
          user: patientUser?._id,
          title: 'تم إكمال الموعد',
          message: `تم إكمال موعدك مع د. ${doctorUser?.name}`,
          type: 'appointment',
          relatedId: String(appointment._id),
        }).then((n) => patientUser?._id && emitNotification(String(patientUser._id), n));
        break;
      }
    }

    await appointment.save();

    if ([AppointmentStatus.CANCELLED, AppointmentStatus.NO_SHOW].includes(target)) {
      await broadcastQueueUpdate(appointment);
    }

    await logAudit(req, {
      action: `appointments.${target}`,
      resource: 'Appointment',
      resourceId: String(appointment._id),
      metadata: { from: fromStatus, cancellationReason },
    });

    res.json({ success: true, appointment });
  } catch (error: any) {
    if (error.statusCode === 400) {
      res.status(400).json({ message: error.message });
      return;
    }
    next(error);
  }
};

async function notifyCounterparts(NotificationModel: any, patientUser: any, doctorUser: any, appointment: any, role: string, reason?: string) {
  const formattedDate = formatArabicDate(new Date(appointment.date));

  if (role === 'patient') {
    if (doctorUser?._id) {
      const notif = await NotificationModel.create({
        user: doctorUser._id,
        title: 'إلغاء موعد من مريض',
        message: `ألغى المريض ${patientUser?.name || ''} موعده ${formattedDate}`,
        type: 'appointment',
        relatedId: String(appointment._id),
      });
      emitNotification(doctorUser._id.toString(), notif);
    }
  } else {
    if (patientUser?._id) {
      const notif = await NotificationModel.create({
        user: patientUser._id,
        title: 'إلغاء موعد',
        message: `تم إلغاء موعدك مع د. ${doctorUser?.name} بتاريخ ${formattedDate}${reason ? ` - ${reason}` : ''}`,
        type: 'appointment',
        relatedId: String(appointment._id),
      });
      emitNotification(patientUser._id.toString(), notif);
    }
    if (doctorUser?._id) {
      const notif = await NotificationModel.create({
        user: doctorUser._id,
        title: 'إلغاء موعد',
        message: `تم إلغاء موعد ${formattedDate} بواسطة الإدارة`,
        type: 'appointment',
        relatedId: String(appointment._id),
      });
      emitNotification(doctorUser._id.toString(), notif);
    }
  }
}

async function broadcastQueueUpdate(appointment: any) {
  try {
    const remaining = await Appointment.find({
      doctor: appointment.doctor,
      date: appointment.date,
      status: { $nin: ['cancelled', 'rejected', 'completed', 'rescheduled'] },
      _id: { $ne: appointment._id },
    })
      .sort({ startTime: 1 })
      .populate({ path: 'patient', populate: { path: 'user', select: '_id telegramChatId' } });

    const doctorPopulated = await Doctor.findById(appointment.doctor).populate('user', 'name');
    const doctorName = (doctorPopulated?.user as any)?.name || '';

    for (let i = 0; i < remaining.length; i++) {
      remaining[i].queueNumber = i + 1;
      await remaining[i].save();

      const p = remaining[i].patient as any;
      if (p?.user?._id) {
        getIO().to(p.user._id.toString()).emit('queueUpdated', {
          appointmentId: remaining[i]._id.toString(),
          queueNumber: i + 1,
          status: remaining[i].status,
        });

        const aptPatientUser = p.user;
        if (aptPatientUser.telegramChatId) {
          sendQueueUpdateMessage(aptPatientUser.telegramChatId, i + 1, doctorName, new Date(remaining[i].date));
        }
      }
    }
  } catch (e) {
    logger.error('[QUEUE BROADCAST]', { message: e instanceof Error ? e.message : String(e) });
  }
}

/* ============ RESCHEDULE ============ */

export const rescheduleAppointment = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { id } = req.params;
    const { date, startTime } = req.body;

    if (!date || !startTime) {
      res.status(400).json({ message: 'التاريخ والوقت الجديدان مطلوبان' });
      return;
    }

    const appointment = await Appointment.findById(id);
    if (!appointment) {
      res.status(404).json({ message: 'الموعد غير موجود' });
      return;
    }
    if (!['pending', 'confirmed'].includes(appointment.status)) {
      res.status(400).json({ message: 'لا يمكن تعديل هذا الموعد في حالته الحالية' });
      return;
    }

    // Patients may only reschedule their own appointments and within policy window
    let bypassWindow = false;
    if (req.user?.role === 'patient') {
      const patient = await Patient.findOne({ user: req.user.id });
      if (!patient || String(appointment.patient) !== String(patient._id)) {
        res.status(403).json({ message: 'لا يمكنك تعديل هذا الموعد' });
        return;
      }
    } else {
      const perms = req.user?.permissions || [];
      if (!perms.includes('appointments.reschedule')) {
        res.status(403).json({ message: 'ليس لديك صلاحية لتعديل المواعيد' });
        return;
      }
      bypassWindow = true;
    }

    const HospitalSettings = (await import('../models/HospitalSettings')).default;
    const settings = await HospitalSettings.getSingleton();
    if (!bypassWindow && settings.rescheduleWindowHours > 0) {
      const aptDateTime = new Date(appointment.date);
      const [h, m] = appointment.startTime.split(':').map(Number);
      aptDateTime.setHours(h, m, 0, 0);
      const hoursUntil = (aptDateTime.getTime() - Date.now()) / (1000 * 60 * 60);
      if (hoursUntil < settings.rescheduleWindowHours) {
        res.status(400).json({
          message: `يمكن تعديل الموعد قبل ${settings.rescheduleWindowHours} ساعة على الأقل. يرجى التواصل مع الاستقبال`,
        });
        return;
      }
    }

    const newAppointment = await createAppointmentInSlot({
      doctorId: String(appointment.doctor),
      patientId: String(appointment.patient),
      date,
      startTime,
      familyMemberId: appointment.familyMemberId,
      familyMemberName: appointment.familyMemberName,
      familyMemberRelation: appointment.familyMemberRelation,
      reason: appointment.reason,
      source: appointment.source === 'reception' ? 'reception' : 'online',
      createdBy: req.user?.id,
      amount: appointment.amount,
      department: appointment.department?.toString(),
      specialty: appointment.specialty?.toString(),
      branch: appointment.branch?.toString(),
      autoConfirm: appointment.status === 'confirmed',
    });

    newAppointment.rescheduledFrom = appointment._id;
    await newAppointment.save();

    /* Original stays in history (never overwritten); closed synchronously —
       a silent failure here would leave two live bookings */
    appointment.status = 'rescheduled';
    await appointment.save();

    await logAudit(req, {
      action: 'appointments.reschedule',
      resource: 'Appointment',
      resourceId: String(newAppointment._id),
      metadata: { originalId: String(appointment._id), date, startTime },
    });

    const NotificationModel = (await import('../models/Notification')).default;
    await appointment.populate({ path: 'patient', populate: { path: 'user', select: '_id telegramChatId name' } });
    const patientUser = (appointment.patient as any)?.user;
    if (patientUser?._id) {
      const notif = await NotificationModel.create({
        user: patientUser._id,
        title: 'تم تعديل الموعد',
        message: `تم تعديل موعدك إلى ${formatArabicDate(new Date(date))} الساعة ${startTime}`,
        type: 'appointment',
        relatedId: String(newAppointment._id),
      });
      emitNotification(String(patientUser._id), notif);
    }

    res.json({ success: true, appointment: newAppointment });
  } catch (error) {
    if (error instanceof SlotUnavailableError) {
      res.status(error.statusCode).json({ message: error.message });
      return;
    }
    next(error);
  }
};

/* ============ PATIENT APPOINTMENT LIST ============ */

export const getPatientAppointments = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const patient = await Patient.findOne({ user: req.user?.id });
    if (!patient) {
      res.status(404).json({ message: 'المريض غير موجود' });
      return;
    }

    const { status, page = '1', limit = '20' } = req.query;
    const query: any = { patient: patient._id };

    if (status) query.status = status;

    const pageNum = Number(page);
    const limitNum = Number(limit);

    const appointments = await Appointment.find(query)
      .populate({
        path: 'doctor',
        populate: { path: 'user', select: 'name email avatar' },
      })
      .sort({ createdAt: -1 })
      .skip((pageNum - 1) * limitNum)
      .limit(limitNum);

    const total = await Appointment.countDocuments(query);

    res.json({
      success: true,
      appointments,
      pagination: { page: pageNum, limit: limitNum, total, pages: Math.ceil(total / limitNum) },
    });
  } catch (error) {
    next(error);
  }
};

/* ============ PATIENT CANCELLATION (own) ============ */

export const cancelAppointment = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const appointment = await Appointment.findById(req.params.id)
      .populate({ path: 'doctor', populate: { path: 'user', select: 'name' } })
      .populate({ path: 'patient', populate: { path: 'user', select: 'telegramChatId' } });

    if (!appointment) {
      res.status(404).json({ message: 'الموعد غير موجود' });
      return;
    }

    const patient = await Patient.findOne({ user: req.user?.id });
    if (!patient || String(appointment.patient) !== String(patient._id)) {
      res.status(403).json({ message: 'لا يمكنك إلغاء هذا الموعد' });
      return;
    }

    if (!['pending', 'confirmed'].includes(appointment.status)) {
      res.status(400).json({ message: 'لا يمكن إلغاء هذا الموعد في حالته الحالية' });
      return;
    }

    // Cancellation policy window
    const settings = await (await import('../models/HospitalSettings')).default.getSingleton();
    if (settings.cancellationWindowHours > 0) {
      const aptDateTime = new Date(appointment.date);
      const [h, m] = appointment.startTime.split(':').map(Number);
      aptDateTime.setHours(h, m, 0, 0);
      const hoursUntil = (aptDateTime.getTime() - Date.now()) / (1000 * 60 * 60);
      if (hoursUntil < settings.cancellationWindowHours) {
        res.status(400).json({
          message: `يمكن إلغاء الموعد قبل ${settings.cancellationWindowHours} ساعة على الأقل. يرجى التواصل مع الاستقبال`,
        });
        return;
      }
    }

    appointment.status = 'cancelled';
    appointment.cancelledBy = 'patient';
    appointment.cancellationReason = req.body.reason;
    await appointment.save();

    const NotificationModel = (await import('../models/Notification')).default;
    const doctorUser = ((appointment.doctor as any)?.user) ? await User.findById((appointment.doctor as any).user._id) : null;

    if (doctorUser) {
      const notif = await NotificationModel.create({
        user: doctorUser._id,
        title: 'إلغاء موعد من مريض',
        message: `ألغى المريض موعده ${formatArabicDate(new Date(appointment.date))}`,
        type: 'appointment',
        relatedId: String(appointment._id),
      });
      emitNotification(doctorUser._id.toString(), notif);
    }

    await broadcastQueueUpdate(appointment);

    await logAudit(req, {
      action: 'appointments.patient_cancel',
      resource: 'Appointment',
      resourceId: String(appointment._id),
    });

    res.json({ success: true, message: 'تم إلغاء الموعد بنجاح' });
  } catch (error) {
    next(error);
  }
};

/* ============ LEGACY TREATMENT (kept for compatibility) ============ */

export const addTreatment = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const doctor = await Doctor.findOne({ user: req.user?.id });
    if (!doctor) {
      res.status(403).json({ message: 'غير مصرح' });
      return;
    }

    const appointment = await Appointment.findById(req.params.id)
      .populate({ path: 'patient', populate: { path: 'user', select: 'name email phone telegramChatId' } });

    if (!appointment) {
      res.status(404).json({ message: 'الموعد غير موجود' });
      return;
    }

    if (String(appointment.doctor) !== String(doctor._id)) {
      res.status(403).json({ message: 'هذا الموعد ليس لك' });
      return;
    }

    appointment.treatment = req.body.treatment;
    await appointment.save();

    await logAudit(req, {
      action: 'medical_records.update',
      resource: 'Appointment',
      resourceId: String(appointment._id),
    });

    const patientUser = (appointment.patient as any)?.user;
    const doctorUser = await User.findById(req.user?.id).select('name');

    const NotificationModel = (await import('../models/Notification')).default;
    if (patientUser?._id) {
      const treatNotif = await NotificationModel.create({
        user: patientUser._id,
        title: 'وصفة طبية جديدة',
        message: `قام د. ${doctorUser?.name || ''} بإضافة وصفة طبية لموعدك`,
        type: 'appointment',
        relatedId: String(appointment._id),
      });
      emitNotification(String(patientUser._id), treatNotif);
    }

    if (patientUser?.telegramChatId && doctorUser) {
      sendTreatmentMessage(patientUser.telegramChatId, doctorUser.name, new Date(appointment.date), req.body.treatment);
    }

    res.json({ success: true, appointment });
  } catch (error) {
    next(error);
  }
};

/* ============ QUEUE INFO ============ */

export const getQueueInfo = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { doctorId } = req.params;

    const today = normalizeDate(new Date());
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);

    const todayAppointments = await Appointment.find({
      doctor: doctorId,
      date: { $gte: today, $lt: tomorrow },
      status: { $nin: ['cancelled', 'rejected'] },
    })
      .select('-treatment')
      .sort({ startTime: 1 });

    // Scope: patients only see aggregate position of themselves
    let myPosition: number | null = null;
    if (req.user?.role === 'patient') {
      const patient = await Patient.findOne({ user: req.user.id });
      if (patient) {
        const idx = todayAppointments.findIndex((a) => String(a.patient) === String(patient._id));
        myPosition = idx === -1 ? null : idx + 1;
      }
    }

    const appointments = todayAppointments.map((a, i) => ({
      id: a._id,
      queueNumber: i + 1,
      status: a.status,
      startTime: a.startTime,
    }));

    res.json({
      success: true,
      queue: {
        totalToday: todayAppointments.length,
        completedSoFar: todayAppointments.filter((a) => a.status === 'completed').length,
        checkedInCount: todayAppointments.filter((a) => a.status === 'checked_in').length,
        myPosition,
        appointments,
      },
    });
  } catch (error) {
    next(error);
  }
};

/* ============ STAFF/RECEPTION LISTING ============ */

export const getAllAppointments = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { status, date, doctorId, source, page = '1', limit = '50' } = req.query;
    const query: any = {};
    if (status) query.status = status;
    if (source) query.source = source;
    if (doctorId) query.doctor = doctorId;
    if (date) {
      const d = normalizeDate(new Date(date as string));
      const nextDay = new Date(d);
      nextDay.setDate(nextDay.getDate() + 1);
      query.date = { $gte: d, $lt: nextDay };
    }

    const pageNum = Number(page);
    const limitNum = Number(limit);

    const [appointments, total] = await Promise.all([
      Appointment.find(query)
        .populate({ path: 'doctor', populate: { path: 'user', select: 'name avatar' } })
        .populate({ path: 'patient', populate: { path: 'user', select: 'name phone avatar mrn' } })
        .sort({ date: -1, startTime: 1 })
        .skip((pageNum - 1) * limitNum)
        .limit(limitNum),
      Appointment.countDocuments(query),
    ]);

    /* Doctors hold appointments.view but must never see hospital money:
       charge/payment fields are stripped unless the caller has finance.view */
    const canSeeMoney = (req.user?.permissions || []).includes('finance.view');
    const safeAppointments = canSeeMoney
      ? appointments
      : appointments.map((a) => {
          const obj = a.toObject();
          delete (obj as any).amount;
          delete (obj as any).isPaid;
          return obj;
        });

    res.json({
      success: true,
      appointments: safeAppointments,
      pagination: { page: pageNum, limit: limitNum, total, pages: Math.ceil(total / limitNum) },
    });
  } catch (error) {
    next(error);
  }
};


export const getPendingReviews = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const patient = await Patient.findOne({ user: req.user?.id });
    if (!patient) {
      res.status(404).json({ message: 'المريض غير موجود' });
      return;
    }

    const completedAppointments = await Appointment.find({
      patient: patient._id,
      status: 'completed',
    }).populate({
      path: 'doctor',
      populate: { path: 'user', select: 'name avatar' },
    });

    const reviews = await Review.find({ patient: patient._id });

    const unreviewed = completedAppointments.filter((a) => {
      if (a.familyMemberName) {
        return !reviews.some((r: any) =>
          r.doctor.toString() === a.doctor._id.toString() &&
          r.familyMemberName === a.familyMemberName
        );
      }
      return !reviews.some((r: any) =>
        r.doctor.toString() === a.doctor._id.toString() &&
        !r.familyMemberName
      );
    });

    res.json({
      success: true,
      pendingReviews: unreviewed.slice(0, 5),
    });
  } catch (error) {
    next(error);
  }
};
