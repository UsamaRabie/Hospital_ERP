import mongoose, { Schema, Document } from 'mongoose';

export interface IProgressNoteDocument extends Document {
  admission: mongoose.Types.ObjectId;
  patient: mongoose.Types.ObjectId;
  doctor: mongoose.Types.ObjectId;
  date: Date;
  subjective?: string;
  objective?: string;
  assessment?: string;
  plan?: string;
  diagnoses?: string[];
  orders?: string[];
  status: 'draft' | 'finalized';
  finalizedAt?: Date;
  finalizedBy?: mongoose.Types.ObjectId;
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

const progressNoteSchema = new Schema<IProgressNoteDocument>(
  {
    admission: { type: Schema.Types.ObjectId, ref: 'InpatientAdmission', required: true },
    patient: { type: Schema.Types.ObjectId, ref: 'Patient', required: true },
    doctor: { type: Schema.Types.ObjectId, ref: 'Doctor', required: true },
    date: { type: Date, default: Date.now },
    subjective: { type: String, maxlength: 4000 },
    objective: { type: String, maxlength: 4000 },
    assessment: { type: String, maxlength: 4000 },
    plan: { type: String, maxlength: 4000 },
    diagnoses: [{ type: String, trim: true, maxlength: 500 }],
    orders: [{ type: String, trim: true, maxlength: 500 }],
    status: { type: String, enum: ['draft', 'finalized'], default: 'draft' },
    finalizedAt: { type: Date },
    finalizedBy: { type: Schema.Types.ObjectId, ref: 'User' },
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

progressNoteSchema.index({ admission: 1, date: 1 });
progressNoteSchema.index({ patient: 1, date: 1 });

export default mongoose.model<IProgressNoteDocument>('ProgressNote', progressNoteSchema);
