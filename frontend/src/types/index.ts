export type UserRoleValue =
  | 'patient'
  | 'doctor'
  | 'hospital_admin'
  | 'accountant'
  | 'receptionist'
  | 'nurse'
  | 'pharmacist'
  | 'lab_technician'
  | 'radiology_technician'
  | 'inventory_manager'
  | 'procurement_officer'
  | 'insurance_officer'
  | 'cashier';

export enum AppointmentStatus {
  PENDING = 'pending',
  CONFIRMED = 'confirmed',
  REJECTED = 'rejected',
  CANCELLED = 'cancelled',
  RESCHEDULED = 'rescheduled',
  CHECKED_IN = 'checked_in',
  IN_CONSULTATION = 'in_consultation',
  COMPLETED = 'completed',
  NO_SHOW = 'no_show',
}

export const ACTIVE_APPOINTMENT_STATUSES: AppointmentStatus[] = [
  AppointmentStatus.PENDING,
  AppointmentStatus.CONFIRMED,
  AppointmentStatus.CHECKED_IN,
  AppointmentStatus.IN_CONSULTATION,
];

export interface IUser {
  _id: string;
  name: string;
  email: string;
  password?: string;
  role: UserRoleValue;
  permissions?: string[];
  googleId?: string;
  avatar?: string;
  phone?: string;
  isActive: boolean;
  isVerified: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface IDoctor {
  _id: string;
  user: IUser | string;
  specialty: string;
  specialtyRef?: { _id: string; name: string } | string;
  department?: { _id: string; name: string } | string;
  branch?: { _id: string; name: string } | string;
  employmentStatus?: 'active' | 'suspended' | 'on_leave' | 'terminated';
  qualifications: string[];
  certifications: string[];
  experience: number;
  bio: string;
  clinicLocation: string;
  slotDuration: number;
  gender?: 'male' | 'female';
  isApproved: boolean;
  rating: number;
  totalReviews: number;
  totalPatients: number;
  totalAppointments: number;
}

export interface IPatient {
  _id: string;
  mrn?: string;
  nationalId?: string;
  source?: 'self_registration' | 'reception' | 'system';
  notes?: string;
  user: IUser | string;
  dateOfBirth?: string;
  gender?: string;
  bloodGroup?: string;
  allergies?: string[];
  medicalHistory?: string;
}

export interface IAppointment {
  _id: string;
  doctor: IDoctor | string;
  patient: IPatient | string;
  date: string;
  startTime: string;
  endTime: string;
  status: AppointmentStatus;
  reason?: string;
  notes?: string;
  treatment?: string;
  queueNumber?: number;
  familyMemberId?: string;
  familyMemberName?: string;
  familyMemberRelation?: string;
  isPaid: boolean;
  paidAt?: string;
  paymentMethod?: 'cash' | 'card' | 'bank_transfer' | 'insurance' | 'other';
  amount: number;
  source?: 'online' | 'reception' | 'telegram' | 'system';
  cancelledBy?: string;
  cancellationReason?: string;
  rescheduledFrom?: IAppointment | string;
  visit?: string;
  prescription?: string;
  checkInTime?: string;
  consultationStartTime?: string;
  completedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface IReview {
  _id: string;
  doctor: IDoctor | string;
  patient: IPatient | string;
  appointment: IAppointment | string;
  familyMemberName?: string;
  familyMemberRelation?: string;
  rating: number;
  comment: string;
  doctorResponse?: string;
  createdAt: string;
  updatedAt: string;
}

export interface INotification {
  _id: string;
  user: IUser | string;
  title: string;
  message: string;
  type: 'appointment' | 'reminder' | 'system' | 'message' | 'review';
  isRead: boolean;
  relatedId?: string;
  createdAt: string;
}

export interface IMessage {
  _id: string;
  sender: IUser | string;
  receiver: IUser | string;
  appointment?: IAppointment | string;
  content: string;
  isRead: boolean;
  createdAt: string;
}

/* ===== ERP types ===== */

export interface IDepartment {
  _id: string;
  name: string;
  nameEn?: string;
  description?: string;
  specialtiesCount?: number;
  doctorsCount?: number;
  isActive: boolean;
}

export interface ISpecialty {
  _id: string;
  name: string;
  nameEn?: string;
  description?: string;
  department?: IDepartment | string;
  doctorsCount?: number;
  isActive: boolean;
}

export interface IBranch {
  _id: string;
  name: string;
  nameEn?: string;
  address?: string;
  phone?: string;
  isActive: boolean;
}

export interface IDoctorSchedule {
  _id: string;
  doctor: IDoctor | string;
  days: {
    day: string;
    isEnabled: boolean;
    startTime: string;
    endTime: string;
    breaks: { startTime: string; endTime: string }[];
    blockedTimes: string[];
    slotDurationOverride?: number;
  }[];
  slotDuration: number;
  effectiveFrom: string;
  isActive: boolean;
}

export interface IScheduleException {
  _id: string;
  doctor: IDoctor | string;
  type: 'leave' | 'vacation' | 'disabled_date' | 'temp_schedule';
  startDate: string;
  endDate: string;
  isAllDay: boolean;
  periods?: { startTime: string; endTime: string }[];
  reason?: string;
  createdBy?: IUser | string;
  createdAt: string;
}

export interface IVisit {
  _id: string;
  patient: IPatient | string;
  doctor: IDoctor | string;
  appointment?: IAppointment | string;
  visitDate: string;
  chiefComplaint?: string;
  symptoms?: string[];
  diagnosis?: string;
  clinicalNotes?: string;
  treatmentPlan?: string;
  followUpDate?: string;
  followUpInstructions?: string;
  vitals?: {
    temperature?: number;
    bloodPressureSystolic?: number;
    bloodPressureDiastolic?: number;
    heartRate?: number;
    respiratoryRate?: number;
    weight?: number;
    height?: number;
    oxygenSaturation?: number;
  };
  prescription?: IPrescription | string;
}

export interface IPrescription {
  _id: string;
  patient: IPatient | string;
  doctor: IDoctor | string;
  appointment?: IAppointment | string;
  items: {
    medication: string;
    dosage: string;
    frequency: string;
    duration: string;
    instructions?: string;
  }[];
  notes?: string;
  isCancelled?: boolean;
  cancelledAt?: string;
  cancelReason?: string;
  notifiedVia?: string[];
  createdAt: string;
}

export interface IEmployee {
  _id: string;
  user?: IUser | string;
  employeeCode: string;
  name: string;
  nameEn?: string;
  email?: string;
  phone?: string;
  position: string;
  department?: IDepartment | string;
  branch?: IBranch | string;
  joiningDate?: string;
  employmentStatus: 'active' | 'suspended' | 'on_leave' | 'terminated';
  contractType?: 'full_time' | 'part_time' | 'contract';
  salary?: number;
}

export interface ISalary {
  _id: string;
  employee: IEmployee | string;
  month: number;
  year: number;
  baseAmount: number;
  bonuses: number;
  deductions: number;
  netAmount: number;
  paymentStatus: 'unpaid' | 'paid';
  paidDate?: string;
  paymentMethod?: 'cash' | 'bank_transfer' | 'cheque';
  notes?: string;
}

export interface IExpense {
  _id: string;
  title: string;
  category: string;
  amount: number;
  branch?: IBranch | string;
  department?: IDepartment | string;
  expenseDate: string;
  vendor?: string;
  referenceNumber?: string;
  notes?: string;
  createdBy?: IUser | string;
}

export interface IFinancialTransaction {
  _id: string;
  type: 'revenue' | 'expense';
  amount: number;
  source: string;
  description?: string;
  transactionDate: string;
}

export interface IAuditLog {
  _id: string;
  actor?: IUser | string;
  actorName?: string;
  actorRole?: string;
  action: string;
  resourceType: string;
  resourceId?: string;
  metadata?: Record<string, unknown>;
  ipAddress?: string;
  userAgent?: string;
  createdAt: string;
}

export interface IHospitalSettings {
  name: string;
  nameEn?: string;
  logoUrl?: string;
  phone?: string;
  email?: string;
  address?: string;
  currency: string;
  taxEnabled: boolean;
  taxPercentage: number;
  workingHoursPerDay: number;
  workingDaysPerWeek: number;
  bookingWindowDays: number;
  cancellationWindowHours: number;
  rescheduleWindowHours: number;
  autoConfirmReceptionBookings: boolean;
  notificationSettings: {
    telegramEnabled: boolean;
    telegramQueueUpdates: boolean;
    emailEnabled: boolean;
    smsEnabled: boolean;
  };
}

export interface ApiResponse<T = any> {
  success: boolean;
  message?: string;
  data?: T;
  token?: string;
  user?: IUser;
  pagination?: {
    page: number;
    limit: number;
    total: number;
    pages: number;
  };
}

/* Doctor stats — NO financial figures (ERP rule) */
export interface DoctorStats {
  totalAppointments: number;
  completedAppointments: number;
  pendingAppointments: number;
  confirmedAppointments: number;
  cancelledAppointments: number;
  noShowAppointments: number;
  totalPatients: number;
  todayAppointments: number;
  /* Today's patients still waiting to be seen — the same set /visits/queue lists. */
  todayWaiting: number;
  monthlyCompletedVisits: { _id: { year: number; month: number }; count: number }[];
  thisMonth: {
    completed: number;
    visitGrowth: number;
    newPatients: number;
    returningPatients: number;
    totalPatients: number;
  };
}

export interface AdminStats {
  totalUsers: number;
  totalDoctors: number;
  totalPatients: number;
  totalAppointments: number;
  totalRevenue: number;
  pendingDoctors: number;
  monthlyAppointments: { _id: number; count: number }[];
  popularSpecialties: { _id: string; count: number }[];
  recentAppointments: IAppointment[];
}
