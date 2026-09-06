import mongoose, { Schema, Document } from 'mongoose';

export interface ICorrectionSnapshot {
  checkInAt?: Date | null;
  checkOutAt?: Date | null;
  attendanceStatus: string;
  notes?: string;
}

export interface IAttendanceCorrectionDocument extends Document {
  attendance: mongoose.Types.ObjectId;
  employee: mongoose.Types.ObjectId; // denormalized for scoping/IDOR guards
  requestedBy: mongoose.Types.ObjectId;
  requestedAt: Date;
  reason: string; // mandatory
  oldValues: ICorrectionSnapshot; // captured at request time
  proposedValues: ICorrectionSnapshot;
  status: 'pending' | 'approved' | 'rejected';
  reviewedBy?: mongoose.Types.ObjectId;
  reviewedAt?: Date;
  reviewNotes?: string;
  createdAt: Date;
  updatedAt: Date;
}

/* Employees never rewrite attendance history directly — they propose, an
   authorized reviewer applies. Original values stay snapshotted here forever. */
const correctionSchema = new Schema<IAttendanceCorrectionDocument>(
  {
    attendance: { type: Schema.Types.ObjectId, ref: 'AttendanceRecord', required: true },
    employee: { type: Schema.Types.ObjectId, ref: 'Employee', required: true },
    requestedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    requestedAt: { type: Date, default: Date.now },
    reason: { type: String, required: true, trim: true, maxlength: 500 },
    oldValues: {
      _id: false,
      checkInAt: { type: Date },
      checkOutAt: { type: Date },
      attendanceStatus: { type: String },
      notes: { type: String },
    },
    proposedValues: {
      _id: false,
      checkInAt: { type: Date },
      checkOutAt: { type: Date },
      attendanceStatus: { type: String },
      notes: { type: String },
    },
    status: {
      type: String,
      enum: ['pending', 'approved', 'rejected'],
      default: 'pending',
    },
    reviewedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    reviewedAt: { type: Date },
    reviewNotes: { type: String, trim: true, maxlength: 500 },
  },
  { timestamps: true }
);

correctionSchema.index({ attendance: 1, status: 1 });
correctionSchema.index({ employee: 1, createdAt: -1 });
correctionSchema.index({ status: 1, createdAt: -1 });

export default mongoose.model<IAttendanceCorrectionDocument>('AttendanceCorrection', correctionSchema);
