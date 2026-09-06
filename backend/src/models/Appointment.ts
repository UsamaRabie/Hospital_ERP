import mongoose, { Schema, Document } from 'mongoose';
import { AppointmentStatus } from '../types';

export interface IAppointmentDocument extends Document {
  doctor: mongoose.Types.ObjectId;
  patient: mongoose.Types.ObjectId;
  familyMemberId?: string;
  familyMemberName?: string;
  familyMemberRelation?: string;
  branch?: mongoose.Types.ObjectId;
  department?: mongoose.Types.ObjectId;
  specialty?: mongoose.Types.ObjectId;
  date: Date;
  startTime: string;
  endTime: string;
  status:
    | 'pending'
    | 'confirmed'
    | 'rejected'
    | 'cancelled'
    | 'rescheduled'
    | 'checked_in'
    | 'in_consultation'
    | 'completed'
    | 'no_show';
  source: 'online' | 'reception' | 'telegram' | 'system';
  createdBy?: mongoose.Types.ObjectId; // user who created it
  reason?: string;
  notes?: string;
  treatment?: string; // legacy field preserved
  visit?: mongoose.Types.ObjectId;
  insurancePolicy?: mongoose.Types.ObjectId;
  insuranceEligibility?: mongoose.Types.ObjectId;
  prescription?: mongoose.Types.ObjectId;
  rescheduledFrom?: mongoose.Types.ObjectId;
  queueNumber?: number;
  checkInTime?: Date;
  consultationStartTime?: Date;
  completedAt?: Date;
  isPaid: boolean;
  paidAt?: Date;
  paymentMethod?: 'cash' | 'card' | 'bank_transfer' | 'insurance' | 'other';
  amount: number;
  cancelledBy?: string;
  cancellationReason?: string;
  reminded24h: boolean;
  reminded2h: boolean;
  reminded1h: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const appointmentSchema = new Schema<IAppointmentDocument>(
  {
    doctor: {
      type: Schema.Types.ObjectId,
      ref: 'Doctor',
      required: true,
    },
    patient: {
      type: Schema.Types.ObjectId,
      ref: 'Patient',
      required: true,
    },
    familyMemberId: { type: String },
    familyMemberName: { type: String },
    familyMemberRelation: { type: String },
    branch: { type: Schema.Types.ObjectId, ref: 'Branch' },
    department: { type: Schema.Types.ObjectId, ref: 'Department' },
    specialty: { type: Schema.Types.ObjectId, ref: 'Specialty' },
    date: { type: Date, required: true },
    startTime: { type: String, required: true, match: [/^([01]\d|2[0-3]):[0-5]\d$/, 'صيغة الوقت يجب أن تكون HH:mm'] },
    endTime: { type: String, required: true, match: [/^([01]\d|2[0-3]):[0-5]\d$/, 'صيغة الوقت يجب أن تكون HH:mm'] },
    status: {
      type: String,
      enum: [
        'pending',
        'confirmed',
        'rejected',
        'cancelled',
        'rescheduled',
        'checked_in',
        'in_consultation',
        'completed',
        'no_show',
      ],
      default: 'pending',
      index: true,
    },
    source: {
      type: String,
      enum: ['online', 'reception', 'telegram', 'system'],
      default: 'online',
    },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
    reason: { type: String, maxlength: 500 },
    notes: { type: String, maxlength: 500 },
    treatment: { type: String, maxlength: 5000 }, // legacy
    visit: { type: Schema.Types.ObjectId, ref: 'Visit' },
    insurancePolicy: { type: Schema.Types.ObjectId, ref: 'InsurancePolicy' },
    insuranceEligibility: { type: Schema.Types.ObjectId, ref: 'Eligibility' },
    prescription: { type: Schema.Types.ObjectId, ref: 'Prescription' },
    rescheduledFrom: { type: Schema.Types.ObjectId, ref: 'Appointment' },
    queueNumber: { type: Number },
    checkInTime: { type: Date },
    consultationStartTime: { type: Date },
    completedAt: { type: Date },
    isPaid: { type: Boolean, default: false },
    /* Payment state is SEPARATE from appointment status:
       a completed visit may still be unpaid (receivable) */
    paidAt: { type: Date },
    paymentMethod: {
      type: String,
      enum: ['cash', 'card', 'bank_transfer', 'insurance', 'other'],
    },
    amount: { type: Number, required: true },
    cancelledBy: { type: String },
    cancellationReason: { type: String },
    reminded24h: { type: Boolean, default: false },
    reminded2h: { type: Boolean, default: false },
    reminded1h: { type: Boolean, default: false },
  },
  {
    timestamps: true,
  }
);

appointmentSchema.index({ doctor: 1, date: 1 });
appointmentSchema.index({ patient: 1, date: -1 });
appointmentSchema.index({ doctor: 1, date: -1 });
appointmentSchema.index({ department: 1 });
appointmentSchema.index({ source: 1, status: 1 });
/* Daily queues and status-filtered lists (reception/admin dashboards) */
appointmentSchema.index({ status: 1, date: 1 });

/**
 * DATABASE-LEVEL DOUBLE BOOKING PROTECTION.
 * A doctor can only have ONE active appointment per (date, startTime).
 * Cancelled/rejected/no-show appointments free their slot.
 */
appointmentSchema.index(
  { doctor: 1, date: 1, startTime: 1 },
  {
    unique: true,
    partialFilterExpression: {
      status: { $in: ['pending', 'confirmed', 'checked_in', 'in_consultation', 'completed'] },
    },
  }
);

export default mongoose.model<IAppointmentDocument>('Appointment', appointmentSchema);
