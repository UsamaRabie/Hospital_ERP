import mongoose, { Schema, Document } from 'mongoose';
import type { DischargeDisposition } from './InpatientAdmission';

export interface IDischargeSummaryDocument extends Document {
  summaryNumber: string;
  admission: mongoose.Types.ObjectId;
  patient: mongoose.Types.ObjectId;
  admissionDiagnosis?: string;
  dischargeDiagnosis?: string;
  hospitalCourse?: string;
  procedures?: string[];
  investigations?: string[];
  medications?: string[];
  conditionAtDischarge?: string;
  followUp?: string;
  instructions?: string;
  dischargeDisposition: DischargeDisposition;
  doctor: mongoose.Types.ObjectId;
  signedAt?: Date;
  signedBy?: mongoose.Types.ObjectId;
  status: 'draft' | 'signed';
  amendments?: Array<{
    note: string;
    amendedBy: mongoose.Types.ObjectId;
    amendedAt: Date;
  }>;
  createdBy?: mongoose.Types.ObjectId;
  updatedBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const dischargeSummarySchema = new Schema<IDischargeSummaryDocument>(
  {
    summaryNumber: { type: String, required: true, unique: true },
    admission: { type: Schema.Types.ObjectId, ref: 'InpatientAdmission', required: true },
    patient: { type: Schema.Types.ObjectId, ref: 'Patient', required: true },
    admissionDiagnosis: { type: String, maxlength: 2000 },
    dischargeDiagnosis: { type: String, maxlength: 2000 },
    hospitalCourse: { type: String, maxlength: 4000 },
    procedures: [{ type: String, trim: true, maxlength: 500 }],
    investigations: [{ type: String, trim: true, maxlength: 500 }],
    medications: [{ type: String, trim: true, maxlength: 500 }],
    conditionAtDischarge: { type: String, maxlength: 2000 },
    followUp: { type: String, maxlength: 2000 },
    instructions: { type: String, maxlength: 2000 },
    dischargeDisposition: { type: String, enum: ['home', 'transfer_to_hospital', 'transfer_to_icu', 'against_medical_advice', 'deceased', 'other'], required: true },
    doctor: { type: Schema.Types.ObjectId, ref: 'Doctor', required: true },
    signedAt: { type: Date },
    signedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    status: { type: String, enum: ['draft', 'signed'], default: 'draft' },
    amendments: [
      {
        note: { type: String, trim: true, maxlength: 2000 },
        amendedBy: { type: Schema.Types.ObjectId, ref: 'User' },
        amendedAt: { type: Date, default: Date.now },
      },
    ],
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

dischargeSummarySchema.index({ admission: 1 }, { unique: true });
dischargeSummarySchema.index({ patient: 1 });

export default mongoose.model<IDischargeSummaryDocument>('DischargeSummary', dischargeSummarySchema);
