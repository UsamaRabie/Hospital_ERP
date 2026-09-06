import mongoose, { Schema, Document, Types } from 'mongoose';

/* Prescription lifecycle (see PHARMACY-ARCHITECTURE.md):
   draft → issued → partially_dispensed → dispensed   (+ cancelled exit)
   Status transitions are enforced in services/prescriptionService.ts —
   clients may never write `status` directly. `isCancelled` is a legacy
   mirror of status==='cancelled' kept for older consumers. */

export type PrescriptionStatus =
  | 'draft'
  | 'issued'
  | 'partially_dispensed'
  | 'dispensed'
  | 'cancelled';

export const PRESCRIPTION_STATUSES: PrescriptionStatus[] = [
  'draft',
  'issued',
  'partially_dispensed',
  'dispensed',
  'cancelled',
];

/** Immutable identity snapshot copied from the Medication catalog at write time. */
export interface IPrescriptionItemSnapshot {
  code?: string;
  genericName?: string;
  brandName?: string;
  strength?: string;
  dosageForm?: string;
  route?: string;
}

export interface IPrescriptionItem {
  medicationId?: mongoose.Types.ObjectId;
  /** Display text — catalog generic name or legacy free-text medication. */
  medication: string;
  snapshot?: IPrescriptionItemSnapshot;
  dosage?: string;
  frequency?: string;
  duration?: string;
  instructions?: string;
  /** Total prescribed units. Immutable once issued. */
  quantity: number;
  /** Single mutable counter maintained ONLY by atomic dispensing ops.
      dispensed = quantity − remainingQuantity (derived, never stored). */
  remainingQuantity: number;
}

export interface IPrescriptionItemDocument extends IPrescriptionItem, Document {}

export interface IPrescriptionDocument extends Document {
  patient: mongoose.Types.ObjectId;
  doctor: mongoose.Types.ObjectId;
  appointment?: mongoose.Types.ObjectId;
  visit?: mongoose.Types.ObjectId;
  items: Types.DocumentArray<IPrescriptionItemDocument>;
  notes?: string;
  status: PrescriptionStatus;
  prescriptionNumber?: string;
  issuedAt?: Date;
  issuedBy?: mongoose.Types.ObjectId;
  isCancelled: boolean; // legacy mirror
  cancelledAt?: Date;
  cancelReason?: string;
  cancelledBy?: mongoose.Types.ObjectId;
  replacedPrescriptionId?: mongoose.Types.ObjectId;
  replacementReason?: string;
  notifiedVia: ('in_app' | 'telegram' | 'email' | 'sms')[];
  createdBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const snapshotSchema = new Schema<IPrescriptionItemSnapshot>(
  {
    code: { type: String, trim: true },
    genericName: { type: String, trim: true },
    brandName: { type: String, trim: true },
    strength: { type: String, trim: true },
    dosageForm: { type: String, trim: true },
    route: { type: String, trim: true },
  },
  { _id: false }
);

const prescriptionItemSchema = new Schema<IPrescriptionItem>(
  {
    medicationId: { type: Schema.Types.ObjectId, ref: 'Medication' },
    medication: { type: String, required: true, trim: true, maxlength: 300 },
    snapshot: { type: snapshotSchema, default: undefined },
    dosage: { type: String, trim: true, maxlength: 200 },
    frequency: { type: String, trim: true, maxlength: 200 },
    duration: { type: String, trim: true, maxlength: 200 },
    instructions: { type: String, trim: true, maxlength: 500 },
    quantity: {
      type: Number,
      min: [1, 'كمية الدواء يجب أن تكون 1 على الأقل'],
      max: [1000, 'كمية الدواء يجب ألا تتجاوز 1000'],
      default: 1,
      validate: {
        validator: Number.isInteger,
        message: 'كمية الدواء يجب أن تكون رقمًا صحيحًا',
      },
    },
    /* Guarded + mutated only inside the atomic dispensing pipeline update */
    remainingQuantity: {
      type: Number,
      min: [0, 'الكمية المتبقية لا يمكن أن تكون سالبة'],
      default: 0,
      validate: {
        validator: Number.isInteger,
        message: 'الكمية المتبقية يجب أن تكون رقمًا صحيحًا',
      },
    },
  },
  { _id: true }
);

const prescriptionSchema = new Schema<IPrescriptionDocument>(
  {
    patient: {
      type: Schema.Types.ObjectId,
      ref: 'Patient',
      required: true,
      index: true,
    },
    doctor: {
      type: Schema.Types.ObjectId,
      ref: 'Doctor',
      required: true,
      index: true,
    },
    appointment: { type: Schema.Types.ObjectId, ref: 'Appointment', index: true },
    visit: { type: Schema.Types.ObjectId, ref: 'Visit', index: true },
    items: {
      type: [prescriptionItemSchema],
      validate: [
        {
          validator: (items: IPrescriptionItem[]) => items.length > 0,
          message: 'الوصفة يجب أن تحتوي على دواء واحد على الأقل',
        },
        {
          validator: (items: IPrescriptionItem[]) => items.length <= 20,
          message: 'الوصفة يجب ألا تتجاوز 20 دواءً',
        },
      ],
    },
    notes: { type: String, trim: true, maxlength: 2000 },
    status: {
      type: String,
      enum: { values: PRESCRIPTION_STATUSES, message: 'حالة الوصفة غير صالحة' },
      default: 'draft',
      index: true,
    },
    /* Assigned atomically at issue time via the Counter service */
    prescriptionNumber: {
      type: String,
      unique: true,
      sparse: true,
      trim: true,
    },
    issuedAt: { type: Date },
    issuedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    /* Legacy mirror of status === 'cancelled' */
    isCancelled: { type: Boolean, default: false, index: true },
    cancelledAt: { type: Date },
    cancelReason: { type: String, trim: true, maxlength: 500 },
    cancelledBy: { type: Schema.Types.ObjectId, ref: 'User' },
    /* Replacement chain: this prescription supersedes replacedPrescriptionId */
    replacedPrescriptionId: { type: Schema.Types.ObjectId, ref: 'Prescription' },
    replacementReason: { type: String, trim: true, maxlength: 500 },
    notifiedVia: [{ type: String, enum: ['in_app', 'telegram', 'email', 'sms'] }],
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

prescriptionSchema.index({ patient: 1, createdAt: -1 });
prescriptionSchema.index({ doctor: 1, createdAt: -1 });
prescriptionSchema.index({ status: 1, createdAt: -1 });

export default mongoose.model<IPrescriptionDocument>('Prescription', prescriptionSchema);
