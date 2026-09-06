import { Response, NextFunction } from 'express';
import Doctor from '../models/Doctor';
import User from '../models/User';
import Appointment from '../models/Appointment';
import Review from '../models/Review';
import { AuthRequest } from '../types';
import { analyzeSymptomsWithAI, getLocalSpecialties, SPECIALTY_SYNONYMS } from '../utils/gemini';
import { resolveDoctorForUser } from '../utils/doctorResolver';
import { getRangeAvailability } from '../services/appointmentEngine';
import { escapeRegexSafe } from '../utils/helpers';

export const getDoctors = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const {
      specialty,
      location,
      minExperience,
      maxExperience,
      minFee,
      maxFee,
      minRating,
      search,
      page = '1',
      limit = '12',
      sort = '-rating',
    } = req.query;

    const query: any = { isApproved: true };

    /* Gender is a fixed enum — allowlist instead of trusting raw input
       (prevents NoSQL operator injection in the filter value). */
    if (req.query.gender === 'male' || req.query.gender === 'female') {
      query.gender = req.query.gender;
    }
    if (specialty) query.specialty = { $regex: escapeRegexSafe(String(specialty)), $options: 'i' };
    if (location) query.clinicLocation = { $regex: escapeRegexSafe(String(location)), $options: 'i' };
    if (minExperience || maxExperience) {
      query.experience = {};
      if (minExperience) query.experience.$gte = Number(minExperience);
      if (maxExperience) query.experience.$lte = Number(maxExperience);
    }
    if (minFee || maxFee) {
      query.consultationFee = {};
      if (minFee) query.consultationFee.$gte = Number(minFee);
      if (maxFee) query.consultationFee.$lte = Number(maxFee);
    }
    if (minRating) query.rating = { $gte: Number(minRating) };
    if (search) {
      /* Search surfaces public doctor attributes only — deliberately NOT
         matching on email, which would let anyone confirm that an arbitrary
         email belongs to a doctor (account enumeration). */
      query.$or = [
        { specialty: { $regex: escapeRegexSafe(String(search)), $options: 'i' } },
        { clinicLocation: { $regex: escapeRegexSafe(String(search)), $options: 'i' } },
        { bio: { $regex: escapeRegexSafe(String(search)), $options: 'i' } },
      ];
    }

    const pageNum = Number(page);
    const limitNum = Number(limit);
    const skip = (pageNum - 1) * limitNum;

    /* Sort allowlist — only known, server-controlled fields can order the
       result set. Arbitrary user sort keys are rejected, not forwarded. */
    const sortAllowlist: Record<string, string> = {
      '-rating': '-rating',
      'rating': 'rating',
      '-consultationFee': '-consultationFee',
      'consultationFee': 'consultationFee',
      '-experience': '-experience',
      'experience': 'experience',
      '-createdAt': '-createdAt',
      'name': 'name',
    };
    const sortKey = sortAllowlist[String(sort)] || '-rating';

    const [doctors, total] = await Promise.all([
      Doctor.find(query)
        .populate('user', 'name email avatar')
        .sort(sortKey)
        .skip(skip)
        .limit(limitNum),
      Doctor.countDocuments(query),
    ]);

    res.json({
      success: true,
      doctors,
      pagination: {
        page: pageNum,
        limit: limitNum,
        total,
        pages: Math.ceil(total / limitNum),
      },
    });
  } catch (error) {
    next(error);
  }
};

export const getMyDoctorProfile = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const doctor = await Doctor.findOne(
      req.user?.role === 'doctor' ? { user: req.user?.id } : { staff: req.user?.id }
    )
      .populate('user', 'name email avatar phone')
      .populate({
        path: 'reviews',
        model: 'Review',
        populate: { path: 'patient', populate: { path: 'user', select: 'name avatar' } },
      });

    if (!doctor) {
      res.status(404).json({ message: 'الطبيب غير موجود' });
      return;
    }

    res.json({ success: true, doctor });
  } catch (error) {
    next(error);
  }
};

export const getDoctorById = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const doctor = await Doctor.findById(req.params.id)
      .populate('user', 'name email avatar phone')
      .populate({
        path: 'reviews',
        model: 'Review',
        populate: { path: 'patient', populate: { path: 'user', select: 'name avatar' } },
      });

    if (!doctor || !doctor.isApproved) {
      res.status(404).json({ message: 'الطبيب غير موجود' });
      return;
    }

    /* Read-only public profile — availability comes from the deterministic
       engine (/api/appointments/range-availability); no legacy slot writes here */

    res.json({ success: true, doctor });
  } catch (error) {
    next(error);
  }
};

export const updateDoctorProfile = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const doctor = await Doctor.findOne({ user: req.user?.id });
    if (!doctor) {
      res.status(404).json({ message: 'الطبيب غير موجود' });
      return;
    }

    /* consultationFee is admin-controlled (via /api/doctors-admin) —
       deliberately NOT editable by the doctor here; attempts are ignored */
    const updateFields = [
      'specialty', 'qualifications', 'certifications', 'experience',
      'bio', 'clinicLocation',
    ];

    updateFields.forEach((field) => {
      if (req.body[field] !== undefined) {
        (doctor as any)[field] = req.body[field];
      }
    });

    if (req.file) {
      const user = await User.findById(req.user?.id);
      if (user) {
        user.avatar = (req.file as any).path;
        await user.save();
      }
    }

    await doctor.save();

    const updated = await Doctor.findById(doctor._id).populate('user', 'name email avatar');

    res.json({ success: true, doctor: updated });
  } catch (error) {
    next(error);
  }
};

export const getDoctorAppointments = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const doctor = await resolveDoctorForUser(req);
    if (!doctor) {
      res.status(404).json({ message: 'الطبيب غير موجود' });
      return;
    }

    const { status, date, page = '1', limit = '20' } = req.query;
    const query: any = { doctor: doctor._id };

    if (status) query.status = status;
    if (date) query.date = new Date(date as string);

    const pageNum = Number(page);
    const limitNum = Number(limit);

    const appointments = await Appointment.find(query)
      .populate({
        path: 'patient',
        populate: { path: 'user', select: 'name email avatar phone' },
      })
      .sort({ date: -1, startTime: -1 })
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

export const getDoctorWeeklyView = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const doctor = await resolveDoctorForUser(req);
    if (!doctor) { res.status(404).json({ message: 'الطبيب غير موجود' }); return; }

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const endDate = new Date(today);
    endDate.setDate(endDate.getDate() + 6);

    /* Availability comes exclusively from the deterministic engine
       (DoctorSchedule + ScheduleException + existing bookings) */
    const [rangeDays, appointments] = await Promise.all([
      getRangeAvailability(String(doctor._id), today, 7),
      Appointment.find({
        doctor: doctor._id,
        date: { $gte: today, $lt: endDate },
        status: { $ne: 'cancelled' },
      })
        .populate({ path: 'patient', populate: { path: 'user', select: 'name phone avatar' } })
        .lean(),
    ]);

    const aptMap = new Map<string, any>();
    const queueMap = new Map<string, number>();
    const byDate = new Map<string, any[]>();
    for (const apt of appointments) {
      const ds = new Date(apt.date).toDateString();
      const key = `${ds}_${apt.startTime}`;
      aptMap.set(key, apt);
      if (!byDate.has(ds)) byDate.set(ds, []);
      byDate.get(ds)!.push(apt);
    }
    for (const [, dayApts] of byDate) {
      dayApts.sort((a, b) => a.startTime.localeCompare(b.startTime));
      dayApts.forEach((apt, i) => {
        queueMap.set(`${new Date(apt.date).toDateString()}_${apt.startTime}`, i + 1);
      });
    }

    const dayNamesArabic = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

    const weeklyView = rangeDays.map((day) => {
      const date = new Date(`${day.date}T00:00:00`);
      const isAvailable = day.isWorkingDay;
      const slots = (isAvailable ? day.slots : []).map((s) => {
        const key = `${date.toDateString()}_${s.startTime}`;
        const apt = aptMap.get(key);
        return {
          startTime: s.startTime,
          endTime: s.endTime,
          date,
          isBooked: !!apt || !s.available,
          appointment: apt ? {
            _id: apt._id,
            status: apt.status,
            patientId: (apt.patient as any)?._id,
            patientName: (apt.patient as any)?.user?.name || 'مريض',
            patientAvatar: (apt.patient as any)?.user?.avatar,
            patientPhone: (apt.patient as any)?.user?.phone,
            reason: apt.reason,
            queueNumber: queueMap.get(key) || apt.queueNumber,
            familyMemberId: apt.familyMemberId,
            familyMemberName: apt.familyMemberName,
            familyMemberRelation: apt.familyMemberRelation,
          } : null,
        };
      });
      return { date: date.toISOString(), dayName: dayNamesArabic[date.getDay()], isAvailable, slots };
    });

    res.json({ success: true, weeklyView });
  } catch (error) {
    next(error);
  }
};

export const getDoctorStats = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const doctor = await Doctor.findOne({ user: req.user?.id });
    if (!doctor) {
      res.status(404).json({ message: 'الطبيب غير موجود' });
      return;
    }

    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const startOfLastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const endOfLastMonth = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999);
    const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    const [
      totalAppointments,
      completedAppointments,
      pendingAppointments,
      confirmedAppointments,
      cancelledAppointments,
      noShowAppointments,
      monthlyCompleted,
      thisMonthCompleted,
      lastMonthCompleted,
      allCompleted,
    ] = await Promise.all([
      Appointment.countDocuments({ doctor: doctor._id }),
      Appointment.countDocuments({ doctor: doctor._id, status: 'completed' }),
      Appointment.countDocuments({ doctor: doctor._id, status: 'pending' }),
      Appointment.countDocuments({ doctor: doctor._id, status: 'confirmed' }),
      Appointment.countDocuments({ doctor: doctor._id, status: 'cancelled' }),
      Appointment.countDocuments({ doctor: doctor._id, status: 'no_show' }),
      Appointment.aggregate([
        { $match: { doctor: doctor._id, status: 'completed' } },
        { $group: { _id: { year: { $year: '$date' }, month: { $month: '$date' } }, count: { $sum: 1 } } },
        { $sort: { '_id.year': 1, '_id.month': 1 } },
      ]),
      Appointment.find({ doctor: doctor._id, status: 'completed', date: { $gte: startOfMonth } }).lean(),
      Appointment.find({ doctor: doctor._id, status: 'completed', date: { $gte: startOfLastMonth, $lte: endOfLastMonth } }).lean(),
      Appointment.find({ doctor: doctor._id, status: 'completed' }).select('patient familyMemberId date').lean(),
    ]);

    // NOTE: No financial figures (revenue/earnings) are exposed to doctors.
    const visitGrowth = lastMonthCompleted.length > 0
      ? ((thisMonthCompleted.length - lastMonthCompleted.length) / lastMonthCompleted.length) * 100
      : 0;

    // Person key = patientId|familyMemberId (empty string for self)
    const personKey = (a: any) => `${a.patient.toString()}|${a.familyMemberId || ''}`;

    const allPersonKeys = [...new Set(allCompleted.map(personKey))].length;

    const thisMonthKeys = new Set(thisMonthCompleted.map(personKey));
    const allBeforeKeys = new Set(
      allCompleted.filter((a: any) => new Date(a.date) < startOfMonth).map(personKey)
    );

    const newPersonsThisMonth = [...thisMonthKeys].filter((k) => !allBeforeKeys.has(k)).length;
    const returningPersonsThisMonth = thisMonthKeys.size - newPersonsThisMonth;

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);

    const todayAppointments = await Appointment.countDocuments({
      doctor: doctor._id,
      date: { $gte: today, $lt: tomorrow },
      status: { $nin: ['cancelled'] },
    });

    res.json({
      success: true,
      stats: {
        totalAppointments,
        completedAppointments,
        pendingAppointments,
        confirmedAppointments,
        cancelledAppointments,
        noShowAppointments,
        totalPatients: allPersonKeys,
        monthlyCompletedVisits: monthlyCompleted,
        thisMonth: {
          completed: thisMonthCompleted.length,
          visitGrowth,
          newPatients: newPersonsThisMonth,
          returningPatients: returningPersonsThisMonth,
          totalPatients: thisMonthKeys.size,
        },
        todayAppointments,
      },
    });
  } catch (error) {
    next(error);
  }
};

export const smartSearch = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { q } = req.query;
    if (!q || typeof q !== 'string') {
      res.status(400).json({ message: 'يرجى إدخال الأعراض' });
      return;
    }

    const result = await analyzeSymptomsWithAI(q);
    if (!result) {
      res.json({
        success: true,
        suggestions: [],
        doctors: [],
        detectedSpecialty: null,
        confidence: 'low',
        disclaimer: 'هذه النتائج للتوعية والمساعدة في اختيار التخصص المناسب، ولا تُعد تشخيصًا طبيًا.',
        message: 'لم نتمكن من تحديد التخصص من وصف الأعراض. حاول كتابة أعراض более تفصيلية أو استخدم البحث العادي.',
      });
      return;
    }

    const { specialty: detectedSpecialty, confidence, alternatives } = result;
    const limit = Number(req.query.limit) || 12;

    const specialtyNames = SPECIALTY_SYNONYMS[detectedSpecialty] || [detectedSpecialty];
    let doctors = await Doctor.find({
      isApproved: true,
      $or: specialtyNames.map((s) => ({ specialty: new RegExp(s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') })),
    })
      .populate('user', 'name email avatar')
      .sort('-rating')
      .limit(limit);

    if (doctors.length === 0) {
      doctors = await Doctor.find({ isApproved: true })
        .populate('user', 'name email avatar')
        .sort('-rating')
        .limit(6);
    }

    const confidenceLabel = confidence === 'high' ? 'متأكد' : confidence === 'medium' ? 'متوسط' : 'منخفض';
    const isAI = !!process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'your-gemini-api-key';

    let message: string;
    if (doctors.length === 0 || !detectedSpecialty) {
      message = 'لم نتمكن من العثور على أطباء متاحين. حاول البحث مرة أخرى.';
    } else if (confidence === 'high') {
      message = isAI
        ? `بناءً على تحليل الذكاء الاصطناعي، التخصص المناسب هو: ${detectedSpecialty}`
        : `بناءً على الأعراض، التخصص المناسب هو: ${detectedSpecialty}`;
    } else {
      message = `نعتقد أن التخصص الأنسب هو: ${detectedSpecialty} (دقة التحديد: ${confidenceLabel})`;
    }

    res.json({
      success: true,
      suggestions: alternatives?.map((s) => ({ specialty: s, score: 5 })) || [],
      detectedSpecialty,
      confidence,
      doctors,
      disclaimer: 'هذه النتائج للتوعية والمساعدة في اختيار التخصص المناسب، ولا تُعد تشخيصًا طبيًا.',
      message,
    });
  } catch (error) {
    next(error);
  }
};

