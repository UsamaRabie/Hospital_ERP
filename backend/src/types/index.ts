import { Request } from 'express';
import { Permission } from '../constants/permissions';

export enum UserRole {
  PATIENT = 'patient',
  DOCTOR = 'doctor',
  SUPER_ADMIN = 'super_admin',
  HOSPITAL_ADMIN = 'hospital_admin',
  ACCOUNTANT = 'accountant',
  RECEPTIONIST = 'receptionist',
  NURSE = 'nurse',
  PHARMACIST = 'pharmacist',
  LAB_TECHNICIAN = 'lab_technician',
  RADIOLOGY_TECHNICIAN = 'radiology_technician',
  INSURANCE_OFFICER = 'insurance_officer',
  INVENTORY_MANAGER = 'inventory_manager',
  PROCUREMENT_OFFICER = 'procurement_officer',
  CASHIER = 'cashier',
}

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

/** Statuses that occupy a slot (used by engine + unique index filter) */
export const ACTIVE_APPOINTMENT_STATUSES: AppointmentStatus[] = [
  AppointmentStatus.PENDING,
  AppointmentStatus.CONFIRMED,
  AppointmentStatus.CHECKED_IN,
  AppointmentStatus.IN_CONSULTATION,
];

export const SLOT_BLOCKING_STATUS_FILTER = {
  $nin: [AppointmentStatus.CANCELLED, AppointmentStatus.REJECTED, AppointmentStatus.NO_SHOW],
};

export interface IUser {
  _id: string;
  name: string;
  email: string;
  password?: string;
  role: UserRole;
  googleId?: string;
  avatar?: string;
  phone?: string;
  isActive: boolean;
  isVerified: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface IDoctor {
  _id: string;
  user: IUser | string;
  specialty: string;
  qualifications: string[];
  certifications: string[];
  experience: number;
  bio: string;
  clinicLocation: string;
  consultationFee: number;
  isApproved: boolean;
  rating: number;
  totalReviews: number;
  totalPatients: number;
  totalAppointments: number;
}

export interface IPatient {
  _id: string;
  user: IUser | string;
  dateOfBirth?: Date;
  gender?: string;
  bloodGroup?: string;
  allergies?: string[];
  medicalHistory?: string;
  favoriteDoctors: string[];
}

export interface IAppointment {
  _id: string;
  doctor: IDoctor | string;
  patient: IPatient | string;
  date: Date;
  startTime: string;
  endTime: string;
  status: AppointmentStatus;
  reason?: string;
  notes?: string;
  isPaid: boolean;
  amount: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface IReview {
  _id: string;
  doctor: IDoctor | string;
  patient: IPatient | string;
  appointment: IAppointment | string;
  rating: number;
  comment: string;
  doctorResponse?: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface INotification {
  _id: string;
  user: IUser | string;
  title: string;
  message: string;
  type: 'appointment' | 'reminder' | 'system' | 'message';
  isRead: boolean;
  relatedId?: string;
}

export interface IMessage {
  _id: string;
  sender: IUser | string;
  receiver: IUser | string;
  appointment?: IAppointment | string;
  content: string;
  isRead: boolean;
  createdAt: Date;
}

export interface AuthRequest extends Request {
  user?: {
    id: string;
    role: UserRole;
    permissions: Permission[];
  };
}
