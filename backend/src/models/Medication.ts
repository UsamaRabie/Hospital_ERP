import mongoose, { Schema, Document } from 'mongoose';

/* Pharmacy master data — WHAT medications exist.
   Deliberately contains NO stock and NO money fields (see PHARMACY-ARCHITECTURE.md).
   Archiving (active=false) preserves history; hard delete is blocked once referenced. */

export const DOSAGE_FORMS = [
  'tablet',
  'capsule',
  'syrup',
  'suspension',
  'injection',
  'cream',
  'ointment',
  'gel',
  'drops',
  'suppository',
  'inhaler',
  'spray',
  'patch',
  'other',
] as const;

export const MEDICATION_ROUTES = [
  'oral',
  'topical',
  'iv',
  'im',
  'sc',
  'rectal',
  'ophthalmic',
  'otic',
  'nasal',
  'inhalation',
  'sublingual',
  'other',
] as const;

export type DosageForm = (typeof DOSAGE_FORMS)[number];
export type MedicationRoute = (typeof MEDICATION_ROUTES)[number];

/** Lowercase + collapse whitespace — powers dedupe and indexed search. */
export function normalizeMedicationName(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, ' ');
}

export interface IMedicationDocument extends Document {
  code: string;
  genericName: string;
  brandName?: string;
  strength?: string;
  dosageForm: DosageForm;
  route: MedicationRoute;
  unit?: string;
  description?: string;
  instructions?: string;
  active: boolean;
  requiresPrescription: boolean;
  controlled: boolean;
  /** Internal normalized shadows (stripped from JSON output). */
  genericNameNormalized?: string;
  brandNameNormalized?: string;
  createdBy?: mongoose.Types.ObjectId;
  updatedBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const medicationSchema = new Schema<IMedicationDocument>(
  {
    code: {
      type: String,
      required: [true, 'رمز الدواء مطلوب'],
      unique: true,
      uppercase: true,
      trim: true,
      minlength: [2, 'رمز الدواء يجب أن يكون على الأقل حرفين'],
      maxlength: [30, 'رمز الدواء يجب ألا يتجاوز 30 حرفًا'],
    },
    genericName: {
      type: String,
      required: [true, 'الاسم العلمي مطلوب'],
      trim: true,
      maxlength: [200, 'الاسم العلمي يجب ألا يتجاوز 200 حرف'],
    },
    brandName: {
      type: String,
      trim: true,
      maxlength: [200, 'الاسم التجاري يجب ألا يتجاوز 200 حرف'],
      default: '',
    },
    strength: {
      type: String,
      trim: true,
      maxlength: [100, 'التركيز يجب ألا يتجاوز 100 حرف'],
      default: '',
    },
    dosageForm: {
      type: String,
      enum: { values: DOSAGE_FORMS, message: 'شكل الجرعة غير صالح' },
      required: [true, 'شكل الجرعة مطلوب'],
    },
    route: {
      type: String,
      enum: { values: MEDICATION_ROUTES, message: 'طريقة الإعطاء غير صالحة' },
      required: [true, 'طريقة الإعطاء مطلوبة'],
    },
    unit: {
      type: String,
      trim: true,
      maxlength: [50, 'وحدة الصرف يجب ألا تتجاوز 50 حرفًا'],
      default: '',
    },
    description: {
      type: String,
      trim: true,
      maxlength: [1000, 'الوصف يجب ألا يتجاوز 1000 حرف'],
      default: '',
    },
    /* Default patient guidance pre-filled on prescription lines */
    instructions: {
      type: String,
      trim: true,
      maxlength: [500, 'الإرشادات يجب ألا تتجاوز 500 حرف'],
      default: '',
    },
    active: {
      type: Boolean,
      default: true,
      index: true,
    },
    requiresPrescription: {
      type: Boolean,
      default: true,
    },
    controlled: {
      type: Boolean,
      default: false,
    },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User' },

    /* Normalized search shadows — internal only, stripped by toJSON */
    genericNameNormalized: { type: String },
    brandNameNormalized: { type: String },
  },
  { timestamps: true }
);

medicationSchema.pre('validate', function (next) {
  this.set('genericNameNormalized', normalizeMedicationName(this.genericName || ''));
  this.set('brandNameNormalized', normalizeMedicationName(this.brandName || ''));
  next();
});

/* Normalized shadows power dedupe + indexed search */
medicationSchema.index({ genericNameNormalized: 1 });
medicationSchema.index({ brandNameNormalized: 1 });
medicationSchema.index({ active: 1, genericNameNormalized: 1 });

medicationSchema.set('toJSON', {
  transform(_doc, ret) {
    delete ret.genericNameNormalized;
    delete ret.brandNameNormalized;
    return ret;
  },
});

const Medication =
  (mongoose.models.Medication as mongoose.Model<IMedicationDocument>) ||
  mongoose.model<IMedicationDocument>('Medication', medicationSchema);

export default Medication;
