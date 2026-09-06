import mongoose, { Schema, Document } from 'mongoose';

export type DischargeReadiness = 'not_ready' | 'planned' | 'ready';

export interface IDischargePlanDocument extends Document {
  admission: mongoose.Types.ObjectId;
  patient: mongoose.Types.ObjectId;
  plannedDischargeDate?: Date;
  dischargeReadiness: DischargeReadiness;
  barriers?: string[];
  followUpRequired: boolean;
  followUpInstructions?: string;
  medications?: string[];
  appointments?: string[];
  responsibleDoctor?: mongoose.Types.ObjectId;
  updatedBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const dischargePlanSchema = new Schema<IDischargePlanDocument>(
  {
    admission: { type: Schema.Types.ObjectId, ref: 'InpatientAdmission', required: true },
    patient: { type: Schema.Types.ObjectId, ref: 'Patient', required: true },
    plannedDischargeDate: { type: Date },
    dischargeReadiness: { type: String, enum: ['not_ready', 'planned', 'ready'], default: 'not_ready' },
    barriers: [{ type: String, trim: true, maxlength: 500 }],
    followUpRequired: { type: Boolean, default: false },
    followUpInstructions: { type: String, maxlength: 2000 },
    medications: [{ type: String, trim: true, maxlength: 500 }],
    appointments: [{ type: String, trim: true, maxlength: 500 }],
    responsibleDoctor: { type: Schema.Types.ObjectId, ref: 'Doctor' },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

dischargePlanSchema.index({ admission: 1 }, { unique: true });

export default mongoose.model<IDischargePlanDocument>('DischargePlan', dischargePlanSchema);
