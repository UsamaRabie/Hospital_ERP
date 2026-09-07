import { Response, NextFunction } from 'express';
import Patient from '../models/Patient';
import Doctor from '../models/Doctor';
import Appointment from '../models/Appointment';
import { AuthRequest } from '../types';
import { logAudit } from '../services/auditService';

export const getMyProfile = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const patient = await Patient.findOne({ user: req.user?.id })
      .populate('user', '-password')
      .populate('favoriteDoctors');
    if (!patient) {
      res.status(404).json({ message: 'ملف المريض غير موجود' });
      return;
    }
    res.json({ success: true, patient });
  } catch (error) { next(error); }
};

export const updateMyProfile = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const patient = await Patient.findOne({ user: req.user?.id });
    if (!patient) {
      res.status(404).json({ message: 'ملف المريض غير موجود' });
      return;
    }
    const { dateOfBirth, gender, bloodGroup, allergies } = req.body;
    if (dateOfBirth) patient.dateOfBirth = dateOfBirth;
    if (gender) patient.gender = gender;
    if (bloodGroup) patient.bloodGroup = bloodGroup;
    if (allergies) patient.allergies = Array.isArray(allergies) ? allergies : [allergies];
    await patient.save();
    res.json({ success: true, patient });
  } catch (error) { next(error); }
};

/* Family Members */
export const getFamilyMembers = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const patient = await Patient.findOne({ user: req.user?.id });
    if (!patient) { res.status(404).json({ message: 'المريض غير موجود' }); return; }
    res.json({ success: true, familyMembers: patient.familyMembers });
  } catch (error) { next(error); }
};

export const addFamilyMember = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const patient = await Patient.findOne({ user: req.user?.id });
    if (!patient) { res.status(404).json({ message: 'المريض غير موجود' }); return; }
    const { name, relation, gender, dateOfBirth } = req.body;
    if (!name || !relation || !gender) {
      res.status(400).json({ message: 'الاسم وصلة القرابة والنوع مطلوبون' });
      return;
    }
    if (dateOfBirth && new Date(dateOfBirth) > new Date()) {
      res.status(400).json({ message: 'تاريخ الميلاد لا يمكن أن يكون في المستقبل' });
      return;
    }
    patient.familyMembers.push({ name, relation, gender, dateOfBirth, chronicDiseases: [], medicalHistory: [], labResults: [], allergies: [] });
    await patient.save();
    res.status(201).json({ success: true, familyMembers: patient.familyMembers });
  } catch (error) { next(error); }
};

export const updateFamilyMember = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const patient = await Patient.findOne({ user: req.user?.id });
    if (!patient) { res.status(404).json({ message: 'المريض غير موجود' }); return; }
    const member = (patient.familyMembers as any).id(req.params.memberId);
    if (!member) { res.status(404).json({ message: 'فرد العائلة غير موجود' }); return; }
    const { name, relation, gender, dateOfBirth, allergies, bloodGroup } = req.body;
    if (name) member.name = name;
    if (relation) member.relation = relation;
    if (gender) member.gender = gender;
    if (dateOfBirth) member.dateOfBirth = dateOfBirth;
    if (allergies) member.allergies = Array.isArray(allergies) ? allergies : [allergies];
    if (bloodGroup) member.bloodGroup = bloodGroup;
    await patient.save();
    res.json({ success: true, familyMembers: patient.familyMembers });
  } catch (error) { next(error); }
};

export const deleteFamilyMember = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const patient = await Patient.findOne({ user: req.user?.id });
    if (!patient) { res.status(404).json({ message: 'المريض غير موجود' }); return; }
    (patient.familyMembers as any).pull(req.params.memberId);
    await patient.save();
    res.json({ success: true, familyMembers: patient.familyMembers });
  } catch (error) { next(error); }
};

/* Medical History */
export const getMedicalHistory = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const patient = await Patient.findOne({ user: req.user?.id });
    if (!patient) { res.status(404).json({ message: 'المريض غير موجود' }); return; }
    const memberIndex = parseInt(req.query.member as string);
    const history = !isNaN(memberIndex) && patient.familyMembers[memberIndex]
      ? patient.familyMembers[memberIndex].medicalHistory
      : patient.medicalHistory;
    res.json({ success: true, medicalHistory: history });
  } catch (error) { next(error); }
};

export const addMedicalHistory = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const patient = await Patient.findOne({ user: req.user?.id });
    if (!patient) { res.status(404).json({ message: 'المريض غير موجود' }); return; }
    const { memberIndex, date, diagnosis, prescription, attachments, sharedWith } = req.body;
    const entry: any = { date: date || new Date(), diagnosis, prescription: prescription || '', attachments: attachments || [], sharedWith: sharedWith || [] };
    if (req.user?.id) {
      const doctor = await Doctor.findOne({ user: req.user?.id });
      if (doctor) entry.doctor = doctor._id;
    }
    if (!isNaN(memberIndex) && patient.familyMembers[memberIndex]) {
      patient.familyMembers[memberIndex].medicalHistory.push(entry);
    } else {
      patient.medicalHistory.push(entry);
    }
    await patient.save();
    res.status(201).json({ success: true, message: 'تم إضافة السجل الطبي' });
  } catch (error) { next(error); }
};

/* Lab Results */
export const getLabResults = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const patient = await Patient.findOne({ user: req.user?.id });
    if (!patient) { res.status(404).json({ message: 'المريض غير موجود' }); return; }
    const memberIndex = parseInt(req.query.member as string);
    const results = !isNaN(memberIndex) && patient.familyMembers[memberIndex]
      ? patient.familyMembers[memberIndex].labResults
      : patient.labResults;
    res.json({ success: true, labResults: results });
  } catch (error) { next(error); }
};

export const addLabResult = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const patient = await Patient.findOne({ user: req.user?.id });
    if (!patient) { res.status(404).json({ message: 'المريض غير موجود' }); return; }
    const { memberIndex, name, file, notes, sharedWith, fileType } = req.body;
    if (!name || !file?.url) { res.status(400).json({ message: 'اسم التحليل ورابط الملف مطلوبان' }); return; }
    const entry = { date: new Date(), name, file: { ...file, type: fileType || file.type || 'url' }, notes: notes || '', sharedWith: sharedWith || [] };
    if (!isNaN(memberIndex) && patient.familyMembers[memberIndex]) {
      patient.familyMembers[memberIndex].labResults.push(entry);
    } else {
      patient.labResults.push(entry);
    }
    await patient.save();
    res.status(201).json({ success: true, message: 'تم إضافة التحليل' });
  } catch (error) { next(error); }
};

function detectFileType(mimetype: string, originalname: string): string {
  if (mimetype.startsWith('image/')) return 'image';
  if (mimetype === 'application/pdf') return 'pdf';
  const ext = originalname.split('.').pop()?.toLowerCase();
  if (ext === 'pdf') return 'pdf';
  if (['doc', 'docx'].includes(ext || '')) return 'doc';
  if (['xls', 'xlsx'].includes(ext || '')) return 'sheet';
  if (['txt'].includes(ext || '')) return 'text';
  return 'file';
}

export const uploadLabResultFile = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    if (!req.file) { res.status(400).json({ message: 'الملف مطلوب' }); return; }
    const file = req.file as any;
    res.json({
      success: true,
      file: {
        url: file.path,
        name: file.originalname,
        type: detectFileType(file.mimetype, file.originalname),
      },
    });
  } catch (error) { next(error); }
};

export const deleteLabResult = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const patient = await Patient.findOne({ user: req.user?.id });
    if (!patient) { res.status(404).json({ message: 'المريض غير موجود' }); return; }
    const memberIndex = parseInt(req.query.member as string);
    const target = !isNaN(memberIndex) && patient.familyMembers[memberIndex]
      ? patient.familyMembers[memberIndex].labResults
      : patient.labResults;
    const idx = (target as any).findIndex((r: any) => r._id.toString() === req.params.id);
    if (idx === -1) { res.status(404).json({ message: 'التحليل غير موجود' }); return; }
    (target as any).splice(idx, 1);
    await patient.save();
    res.json({ success: true, message: 'تم حذف التحليل' });
  } catch (error) { next(error); }
};

/* Chronic Diseases */
export const getChronicDiseases = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const patient = await Patient.findOne({ user: req.user?.id });
    if (!patient) { res.status(404).json({ message: 'المريض غير موجود' }); return; }
    const memberIndex = parseInt(req.query.member as string);
    const diseases = !isNaN(memberIndex) && patient.familyMembers[memberIndex]
      ? patient.familyMembers[memberIndex].chronicDiseases
      : patient.chronicDiseases;
    res.json({ success: true, chronicDiseases: diseases });
  } catch (error) { next(error); }
};

export const addChronicDisease = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const patient = await Patient.findOne({ user: req.user?.id });
    if (!patient) { res.status(404).json({ message: 'المريض غير موجود' }); return; }
    const { memberIndex, name, diagnosedDate, notes, reminderInterval } = req.body;
    if (!name) { res.status(400).json({ message: 'اسم المرض مطلوب' }); return; }
    const entry: any = { name, diagnosedDate: diagnosedDate || new Date(), notes: notes || '' };
    if (reminderInterval) {
      entry.reminderInterval = reminderInterval;
      const nextDate = new Date();
      nextDate.setDate(nextDate.getDate() + reminderInterval);
      entry.nextReminder = nextDate;
    }
    if (!isNaN(memberIndex) && patient.familyMembers[memberIndex]) {
      patient.familyMembers[memberIndex].chronicDiseases.push(entry);
    } else {
      patient.chronicDiseases.push(entry);
    }
    await patient.save();
    res.status(201).json({ success: true, message: 'تم إضافة المرض' });
  } catch (error) { next(error); }
};

/* Doctor-viewable patient data (shared with doctor, or with care relationship) */
export const getSharedPatientData = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const doctor = await Doctor.findOne({ user: req.user?.id });
    if (!doctor) { res.status(403).json({ message: 'غير مصرح' }); return; }
    const patient = await Patient.findById(req.params.patientId).populate('user', 'name email avatar phone');
    if (!patient) { res.status(404).json({ message: 'المريض غير موجود' }); return; }
    const doctorId = doctor._id;
    /* IDOR guard: doctor must have an appointment with this patient
       or at least one record explicitly shared with them */
    const hasCareRelationship = await Appointment.exists({ doctor: doctorId, patient: req.params.patientId });
    if (!hasCareRelationship) {
      const hasShared =
        (patient.medicalHistory as any[]).some((e: any) => e.sharedWith?.some((s: any) => s.toString() === doctorId.toString())) ||
        (patient.labResults as any[]).some((e: any) => e.sharedWith?.some((s: any) => s.toString() === doctorId.toString())) ||
        (patient.familyMembers as any[]).some(
          (fm: any) =>
            (fm.medicalHistory as any[]).some((e: any) => e.sharedWith?.some((s: any) => s.toString() === doctorId.toString())) ||
            (fm.labResults as any[]).some((e: any) => e.sharedWith?.some((s: any) => s.toString() === doctorId.toString()))
        );
      if (!hasShared) { res.status(403).json({ message: 'ليس لديك صلاحية للوصول لسجل هذا المريض' }); return; }
    }
    const filterShared = (entries: any[]) => entries.filter((e: any) => e.sharedWith?.some((s: any) => s.toString() === doctorId.toString()));
    res.json({
      success: true,
      patient: {
        _id: patient._id,
        user: patient.user,
        allergies: patient.allergies,
        bloodGroup: patient.bloodGroup,
        chronicDiseases: patient.chronicDiseases,
        medicalHistory: filterShared(patient.medicalHistory),
        labResults: filterShared(patient.labResults),
        familyMembers: patient.familyMembers.map((fm: any) => ({
          ...(fm.toObject ? fm.toObject() : fm),
          medicalHistory: filterShared(fm.medicalHistory),
          labResults: filterShared(fm.labResults),
        })),
      },
    });
  } catch (error) { next(error); }
};

/* Favorites */
export const getFavorites = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const patient = await Patient.findOne({ user: req.user?.id }).populate({
      path: 'favoriteDoctors',
      populate: { path: 'user', select: 'name email avatar' },
    });
    if (!patient) { res.status(404).json({ message: 'المريض غير موجود' }); return; }
    res.json({ success: true, doctors: patient.favoriteDoctors });
  } catch (error) { next(error); }
};

export const toggleFavorite = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const patient = await Patient.findOne({ user: req.user?.id });
    if (!patient) { res.status(404).json({ message: 'المريض غير موجود' }); return; }
    const doctorId = req.params.doctorId;
    const idx = patient.favoriteDoctors.findIndex((d: any) => d.toString() === doctorId);
    let isFavorite = false;
    if (idx === -1) {
      patient.favoriteDoctors.push(doctorId as any);
      isFavorite = true;
    } else {
      patient.favoriteDoctors.splice(idx, 1);
    }
    await patient.save();
    res.json({ success: true, isFavorite, message: isFavorite ? 'تمت الإضافة إلى المفضلين' : 'تمت الإزالة من المفضلين' });
  } catch (error) { next(error); }
};

/* Doctor views patient full history (only with appointment) */
export const getPatientFullHistoryForDoctor = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const doctor = await Doctor.findOne({ user: req.user?.id });
    if (!doctor) { res.status(403).json({ message: 'غير مصرح' }); return; }

    const memberId = req.query.member as string | undefined;
    const appointmentFilter: any = {
      doctor: doctor._id,
      patient: req.params.patientId,
      status: { $in: ['confirmed', 'completed'] },
    };
    if (memberId) appointmentFilter.familyMemberId = memberId;

    const latestAppt = await Appointment.findOne(appointmentFilter).sort({ date: -1 }).select('_id');

    if (!latestAppt) {
      res.status(403).json({ message: 'ليس لديك موعد مع هذا المريض' });
      return;
    }

    const patient = await Patient.findById(req.params.patientId).populate('user', 'name email avatar phone dateOfBirth');
    if (!patient) { res.status(404).json({ message: 'المريض غير موجود' }); return; }

    /* Business rule: a treating doctor (confirmed/completed appointment exists)
       may view the patient's full medical history — clinical data only. */
    await logAudit(req, {
      action: 'medical_records.view',
      resource: 'Patient',
      resourceId: String(req.params.patientId),
      metadata: { scope: memberId ? 'family_member' : 'patient', appointmentId: latestAppt._id.toString() },
    });

    const treatmentFilter: any = {
      doctor: doctor._id,
      patient: req.params.patientId,
      treatment: { $ne: null, $exists: true },
    };
    if (memberId) {
      treatmentFilter.familyMemberId = memberId;
    } else {
      treatmentFilter.familyMemberId = { $exists: false };
    }

    const allTreatments = await Appointment.find(treatmentFilter)
      .populate({ path: 'doctor', populate: { path: 'user', select: 'name' } })
      .select('date treatment startTime doctor familyMemberName familyMemberRelation')
      .sort({ date: -1 });

    if (memberId) {
      const member = (patient.familyMembers as any[]).find((m: any) => m._id?.toString() === memberId);
      if (!member) {
        res.status(404).json({ message: 'فرد العائلة غير موجود' });
        return;
      }
      res.json({
        success: true,
        patient: {
          _id: patient._id,
          user: patient.user,
          isFamilyMember: true,
          familyMemberId: member._id,
          familyMemberName: member.name,
          familyMemberRelation: member.relation,
          dateOfBirth: member.dateOfBirth,
          bloodGroup: member.bloodGroup,
          allergies: member.allergies,
          chronicDiseases: member.chronicDiseases,
          medicalHistory: member.medicalHistory,
          labResults: member.labResults,
          treatments: allTreatments,
          latestAppointmentId: latestAppt._id,
        },
      });
      return;
    }

    res.json({
      success: true,
      patient: {
        _id: patient._id,
        user: patient.user,
        isFamilyMember: false,
        dateOfBirth: patient.dateOfBirth,
        bloodGroup: patient.bloodGroup,
        allergies: patient.allergies,
        chronicDiseases: patient.chronicDiseases,
        medicalHistory: patient.medicalHistory,
        labResults: patient.labResults,
        familyMembers: patient.familyMembers,
        treatments: allTreatments,
        latestAppointmentId: latestAppt._id,
      },
    });
  } catch (error) { next(error); }
};

export const getMyTreatments = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const patient = await Patient.findOne({ user: req.user?.id });
    if (!patient) { res.status(404).json({ message: 'المريض غير موجود' }); return; }

    const memberIndex = req.query.member as string | undefined;

    const filter: any = {
      patient: patient._id,
      treatment: { $ne: null, $exists: true },
    };

    if (memberIndex !== undefined && memberIndex !== '') {
      const idx = parseInt(memberIndex, 10);
      const member = (patient.familyMembers as any[])?.[idx];
      if (member) {
        filter.familyMemberId = member._id?.toString();
      } else {
        filter.familyMemberId = { $exists: false };
      }
    } else {
      filter.familyMemberId = { $exists: false };
    }

    const pageNum = Math.max(Number(req.query.page) || 1, 1);
    const limitNum = Math.min(Math.max(Number(req.query.limit) || 20, 1), 50);
    const [treatments, total] = await Promise.all([
      Appointment.find(filter)
        .populate({ path: 'doctor', populate: { path: 'user', select: 'name' } })
        .select('date startTime treatment doctor familyMemberName')
        .sort({ date: -1 })
        .skip((pageNum - 1) * limitNum)
        .limit(limitNum)
        .lean(),
      Appointment.countDocuments(filter),
    ]);

    res.json({ success: true, treatments, pagination: { page: pageNum, limit: limitNum, total, pages: Math.ceil(total / limitNum) } });
  } catch (error) { next(error); }
};
