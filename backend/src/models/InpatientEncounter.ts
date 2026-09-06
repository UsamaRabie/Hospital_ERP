import mongoose, { Schema, Document } from 'mongoose';

export type EncounterType = 'round' | 'consultation' | 'progress_note' | 'procedure' | 'other';
export type EncounterStatus = 'draft' | 'finalized';

export interface IInpatientEncounterDocument extends Document {
  encounterNumber: string;
  admission: mongoose.Types.ObjectId;
  patient: mongoose.Types.ObjectId;
  doctor: mongoose.Types.ObjectId;
  encounterDate: Date;
  encounterType: EncounterType;
  chiefComplaint?: string;
  assessment?: string;
  diagnosis?: string;
  plan?: string;
  notes?: string;
  status: EncounterStatus;
  createdBy?: mongoose.Types.ObjectId;
  updatedBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const encounterSchema = new Schema<IInpatientEncounterDocument>(
  {
    encounterNumber: { type: String, required: true, unique: true, trim: true, uppercase: true },
    admission: { type: Schema.Types.ObjectId, ref: 'InpatientAdmission', required: true },
    patient: { type: Schema.Types.ObjectId, ref: 'Patient', required: true },
    doctor: { type: Schema.Types.ObjectId, ref: 'Doctor', required: true },
    encounterDate: { type: Date, default: Date.now },
    encounterType: { type: String, enum: ['round', 'consultation', 'progress_note', 'procedure', 'other'], default: 'round' },
    chiefComplaint: { type: String, maxlength: 1000 },
    assessment: { type: String, maxlength: 2000 },
    diagnosis: { type: String, maxlength: 1000 },
    plan: { type: String, maxlength: 2000 },
    notes: { type: String, maxlength: 2000 },
    status: { type: String, enum: ['draft', 'finalized'], default: 'draft' },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

encounterSchema.index({ admission: 1, encounterDate: 1 });
encounterSchema.index({ patient: 1, encounterDate: 1 });
encounterSchema.index({ doctor: 1, encounterDate: 1 });

export default mongoose.model<IInpatientEncounterDocument>('InpatientEncounter', encounterSchema);
