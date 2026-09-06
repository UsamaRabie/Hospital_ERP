import mongoose, { Schema, Document } from 'mongoose';

export type MedAdminStatus = 'scheduled' | 'administered' | 'missed' | 'held' | 'cancelled';
export type MedAdminRoute = 'PO' | 'IV' | 'IM' | 'SC' | 'SL' | 'TOPICAL' | 'INHALED' | 'RECTAL' | 'OTHER';

export interface IMedicationAdministrationDocument extends Document {
  admission: mongoose.Types.ObjectId;
  patient: mongoose.Types.ObjectId;
  prescription?: mongoose.Types.ObjectId;
  medication: mongoose.Types.ObjectId;
  dose: string;
  unit?: string;
  route: MedAdminRoute;
  scheduledAt?: Date;
  administeredAt?: Date;
  status: MedAdminStatus;
  administeredBy?: mongoose.Types.ObjectId;
  reason?: string;
  notes?: string;
  createdAt: Date;
  updatedAt: Date;
}

const medAdminSchema = new Schema<IMedicationAdministrationDocument>(
  {
    admission: { type: Schema.Types.ObjectId, ref: 'InpatientAdmission', required: true },
    patient: { type: Schema.Types.ObjectId, ref: 'Patient', required: true },
    prescription: { type: Schema.Types.ObjectId, ref: 'Prescription' },
    medication: { type: Schema.Types.ObjectId, ref: 'Medication', required: true },
    dose: { type: String, required: true, trim: true, maxlength: 60 },
    unit: { type: String, trim: true, maxlength: 30 },
    route: { type: String, enum: ['PO', 'IV', 'IM', 'SC', 'SL', 'TOPICAL', 'INHALED', 'RECTAL', 'OTHER'], default: 'PO' },
    scheduledAt: { type: Date },
    administeredAt: { type: Date },
    status: { type: String, enum: ['scheduled', 'administered', 'missed', 'held', 'cancelled'], default: 'scheduled' },
    administeredBy: { type: Schema.Types.ObjectId, ref: 'User' },
    reason: { type: String, maxlength: 500 },
    notes: { type: String, maxlength: 500 },
  },
  { timestamps: true }
);

/* Idempotency: at most ONE administration per (admission, medication, scheduledAt).
   Duplicate concurrent administration of the same scheduled dose is rejected
   by this unique index (duplicate-key 11000). scheduledAt may be null for
   ad-hoc doses; use a partial index that only constrains scheduled doses. */
medAdminSchema.index(
  { admission: 1, medication: 1, scheduledAt: 1 },
  { unique: true, partialFilterExpression: { scheduledAt: { $type: 'date' } } }
);
medAdminSchema.index({ admission: 1, scheduledAt: 1 });
medAdminSchema.index({ admission: 1, status: 1 });
medAdminSchema.index({ patient: 1, status: 1 });

export default mongoose.model<IMedicationAdministrationDocument>('MedicationAdministration', medAdminSchema);
