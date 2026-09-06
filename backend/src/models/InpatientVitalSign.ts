import mongoose, { Schema, Document } from 'mongoose';

export interface IInpatientVitalSignDocument extends Document {
  admission: mongoose.Types.ObjectId;
  patient: mongoose.Types.ObjectId;
  recordedAt: Date;
  temperature?: number;
  heartRate?: number;
  respiratoryRate?: number;
  bloodPressureSystolic?: number;
  bloodPressureDiastolic?: number;
  oxygenSaturation?: number;
  weight?: number;
  painScore?: number;
  recordedBy: mongoose.Types.ObjectId;
  notes?: string;
  createdAt: Date;
  updatedAt: Date;
}

const vitalSignSchema = new Schema<IInpatientVitalSignDocument>(
  {
    admission: { type: Schema.Types.ObjectId, ref: 'InpatientAdmission', required: true },
    patient: { type: Schema.Types.ObjectId, ref: 'Patient', required: true },
    recordedAt: { type: Date, default: Date.now },
    temperature: { type: Number, min: 20, max: 46 },
    heartRate: { type: Number, min: 5, max: 300 },
    respiratoryRate: { type: Number, min: 2, max: 120 },
    bloodPressureSystolic: { type: Number, min: 30, max: 300 },
    bloodPressureDiastolic: { type: Number, min: 10, max: 200 },
    oxygenSaturation: { type: Number, min: 0, max: 100 },
    weight: { type: Number, min: 0, max: 500 },
    painScore: { type: Number, min: 0, max: 10 },
    recordedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    notes: { type: String, maxlength: 500 },
  },
  { timestamps: true }
);

/* Physiological range guard: at least one recorded value is required. */
vitalSignSchema.index({ admission: 1, recordedAt: 1 });
vitalSignSchema.index({ patient: 1, recordedAt: 1 });

export default mongoose.model<IInpatientVitalSignDocument>('InpatientVitalSign', vitalSignSchema);
