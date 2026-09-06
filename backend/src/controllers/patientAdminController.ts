import { Response, NextFunction } from 'express';
import mongoose from 'mongoose';
import Patient from '../models/Patient';
import User from '../models/User';
import { AuthRequest } from '../types';
import { logAudit } from '../services/auditService';

function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

async function nextMrn(): Promise<string> {
  /* Atomic monotonic sequence — count-based generation reused numbers
     after deletions and collided under concurrent registrations */
  const { nextMrnCode } = await import('../services/counterService');
  return nextMrnCode();
}

/**
 * Receptionist/Admin patient search.
 * Authorized fields: name, phone, MRN, national ID.
 */
export const searchPatients = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { q, page = '1', limit = '20' } = req.query;
    const pageNum = Number(page);
    const limitNum = Number(limit);

    const query: any = {};
    if (q) {
      const raw = String(q).trim();
      const term = escapeRegex(raw);
      const phoneDigits = raw.replace(/\D/g, '');

      /* Index-friendly exact hits first: full MRN or a long phone number
         resolves without a collection-wide regex scan */
      if (/^MRN-\d{4}-\d{6}$/i.test(raw)) {
        const direct = await Patient.findOne({ mrn: raw.toUpperCase() }).populate(
          'user',
          'name email phone avatar isActive createdAt'
        );
        if (direct) {
          res.json({ success: true, patients: [direct], pagination: { page: 1, limit: limitNum, total: 1, pages: 1 } });
          return;
        }
      }
      if (phoneDigits.length >= 9) {
        const tail = phoneDigits.slice(-9);
        const phoneOwner = await User.findOne({ phone: { $regex: `${tail}$` } }).select('_id');
        if (phoneOwner) {
          const directPatient = await Patient.findOne({ user: phoneOwner._id }).populate(
            'user',
            'name email phone avatar isActive createdAt'
          );
          if (directPatient) {
            res.json({
              success: true,
              patients: [directPatient],
              pagination: { page: 1, limit: limitNum, total: 1, pages: 1 },
            });
            return;
          }
        }
      }

      const userMatches = await User.find({
        $or: [{ name: { $regex: term, $options: 'i' } }, ...(phoneDigits ? [{ phone: { $regex: phoneDigits } }] : [])],
      }).select('_id');

      query.$or = [
        { user: { $in: userMatches.map((u) => u._id) } },
        { mrn: { $regex: term, $options: 'i' } },
        { nationalId: { $regex: term } },
      ];
    }

    const [patients, total] = await Promise.all([
      Patient.find(query)
        .populate('user', 'name email phone avatar isActive createdAt')
        /* Directory rows stay lean: embedded clinical arrays (up to caps of
           200 entries each) must never ship inside a 100-row list payload.
           Full detail remains available via GET /staff-patients/:id */
        .select('-medicalHistory -labResults -chronicDiseases -allergies -familyMembers -favoriteDoctors')
        .sort({ createdAt: -1 })
        .skip((pageNum - 1) * limitNum)
        .limit(limitNum),
      Patient.countDocuments(query),
    ]);

    res.json({
      success: true,
      patients,
      pagination: { page: pageNum, limit: limitNum, total, pages: Math.ceil(total / limitNum) },
    });
  } catch (error) {
    next(error);
  }
};

export const getPatientByIdStaff = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const patient = await Patient.findById(req.params.id)
      .populate('user', 'name email phone avatar telegramChatId createdAt')
      .select('-medicalHistory -labResults'); // demographics only; medical data via doctor flow

    if (!patient) {
      res.status(404).json({ message: 'المريض غير موجود' });
      return;
    }

    await logAudit(req, {
      action: 'patients.view',
      resource: 'Patient',
      resourceId: String(patient._id),
    });

    res.json({ success: true, patient });
  } catch (error) {
    next(error);
  }
};

/**
 * Walk-in patient creation by reception.
 * Email/password are optional; a login-less account is provisioned with a
 * placeholder email that the patient can claim later via registration support.
 */
export const createPatientByReception = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { name, phone, email, nationalId, dateOfBirth, gender, bloodGroup, notes } = req.body;

    if (!name || !phone) {
      res.status(400).json({ message: 'الاسم ورقم الهاتف مطلوبان' });
      return;
    }

    // Duplicate check by phone
    const existingUser = await User.findOne({ phone });
    if (existingUser) {
      const existingPatient = await Patient.findOne({ user: existingUser._id }).populate('user', 'name phone');
      res.status(409).json({
        success: false,
        message: 'يوجد مريض مسجل بنفس رقم الهاتف',
        existingPatient,
      });
      return;
    }

    const mrn = await nextMrn();
    const finalEmail =
      email?.trim() ||
      `${mrn.toLowerCase()}@walkin.local`;

    if (email && (await User.findOne({ email: finalEmail }))) {
      res.status(400).json({ message: 'البريد الإلكتروني مسجل مسبقاً' });
      return;
    }

    const user = await User.create({
      name,
      email: finalEmail.toLowerCase(),
      phone,
      role: 'patient',
      isVerified: !!email, // only verified if a real email provided
      isActive: true,
      // no password -> cannot log in until claimed
    });

    const patient = await Patient.create({
      user: user._id,
      mrn,
      nationalId,
      dateOfBirth,
      gender,
      bloodGroup,
      notes,
      source: 'reception',
      createdBy: req.user?.id,
    });

    await logAudit(req, {
      action: 'patients.create',
      resource: 'Patient',
      resourceId: String(patient._id),
      metadata: { name, phone, mrn },
    });

    res.status(201).json({
      success: true,
      message: 'تم إنشاء ملف المريض بنجاح',
      patient: await Patient.findById(patient._id).populate('user', 'name phone email'),
    });
  } catch (error) {
    next(error);
  }
};

export const updatePatientByStaff = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const patient = await Patient.findById(req.params.id);
    if (!patient) {
      res.status(404).json({ message: 'المريض غير موجود' });
      return;
    }

    const allowedPatient = ['nationalId', 'dateOfBirth', 'gender', 'bloodGroup', 'notes'];
    for (const key of allowedPatient) {
      if (req.body[key] !== undefined) (patient as any)[key] = req.body[key];
    }
    await patient.save();

    const allowedUser = ['name', 'phone'];
    const userUpdates: any = {};
    for (const key of allowedUser) {
      if (req.body[key] !== undefined) userUpdates[key] = req.body[key];
    }
    if (Object.keys(userUpdates).length > 0) {
      await User.findByIdAndUpdate(patient.user, userUpdates);
    }

    await logAudit(req, {
      action: 'patients.update',
      resource: 'Patient',
      resourceId: String(patient._id),
      metadata: { ...userUpdates, ...req.body },
    });

    res.json({ success: true, patient: await Patient.findById(patient._id).populate('user', 'name phone email') });
  } catch (error) {
    next(error);
  }
};
