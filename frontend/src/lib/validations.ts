import { z } from 'zod';

export const loginSchema = z.object({
  email: z.string().email('البريد الإلكتروني غير صحيح'),
  password: z.string().min(6, 'كلمة المرور يجب أن تكون 6 أحرف على الأقل'),
});

export const registerSchema = z.object({
  name: z.string().min(2, 'الاسم يجب أن يكون حرفين على الأقل').max(100, 'الاسم طويل جداً'),
  email: z.string().email('البريد الإلكتروني غير صحيح'),
  password: z.string().min(6, 'كلمة المرور يجب أن تكون 6 أحرف على الأقل'),
  confirmPassword: z.string().min(6, 'تأكيد كلمة المرور مطلوب'),
  role: z.literal('patient').optional().default('patient'),
}).refine((data) => data.password === data.confirmPassword, {
  message: 'كلمة المرور غير متطابقة',
  path: ['confirmPassword'],
});

export const doctorProfileSchema = z.object({
  specialty: z.string().min(1, 'التخصص مطلوب'),
  qualifications: z.array(z.string()).optional(),
  experience: z.number().min(0, 'سنوات الخبرة يجب أن تكون 0 أو أكثر'),
  bio: z.string().max(2000, 'السيرة الذاتية طويلة جداً').optional(),
  clinicLocation: z.string().min(1, 'موقع العيادة مطلوب'),
  consultationFee: z.number().min(0, 'رسوم الاستشارة يجب أن تكون 0 أو أكثر'),
});

export const patientProfileSchema = z.object({
  dateOfBirth: z.string().optional(),
  gender: z.string().optional(),
  bloodGroup: z.string().optional(),
  allergies: z.array(z.string()).optional(),
  medicalHistory: z.string().optional(),
});

export const appointmentSchema = z.object({
  doctorId: z.string().min(1, 'الطبيب مطلوب'),
  date: z.string().min(1, 'التاريخ مطلوب'),
  startTime: z.string().min(1, 'وقت البدء مطلوب'),
  endTime: z.string().min(1, 'وقت الانتهاء مطلوب'),
  reason: z.string().max(500, 'سبب الزيارة طويل جداً').optional(),
});

export const reviewSchema = z.object({
  rating: z.number().min(1, 'التقييم مطلوب').max(5),
  comment: z.string().min(1, 'التعليق مطلوب').max(1000, 'التعليق طويل جداً'),
});

export type LoginFormData = z.infer<typeof loginSchema>;
export type RegisterFormData = z.infer<typeof registerSchema>;
export type DoctorProfileFormData = z.infer<typeof doctorProfileSchema>;
export type PatientProfileFormData = z.infer<typeof patientProfileSchema>;
export type AppointmentFormData = z.infer<typeof appointmentSchema>;
export type ReviewFormData = z.infer<typeof reviewSchema>;
