import mongoose, { Schema, Document } from 'mongoose';

export type OvertimeStatus = 'draft' | 'pending' | 'approved' | 'rejected' | 'cancelled';

export interface IOvertimeRequestDocument extends Document {
  overtimeNumber: string; // OT-YYYY-NNNNNN
  employee: mongoose.Types.ObjectId;
  branch?: mongoose.Types.ObjectId;
  shift?: mongoose.Types.ObjectId;
  date: Date; // date-only
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  requestedMinutes: number; // computed server-side
  reason: string;
  status: OvertimeStatus;
  requestedBy: mongoose.Types.ObjectId;
  approvedBy?: mongoose.Types.ObjectId;
  approvedAt?: Date;
  rejectedBy?: mongoose.Types.ObjectId;
  rejectedAt?: Date;
  rejectionReason?: string;
  cancellationReason?: string;
  cancelledBy?: mongoose.Types.ObjectId;
  cancelledAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

const overtimeRequestSchema = new Schema<IOvertimeRequestDocument>(
  {
    overtimeNumber: { type: String, required: true, unique: true, trim: true, uppercase: true },
    employee: { type: Schema.Types.ObjectId, ref: 'Employee', required: true },
    branch: { type: Schema.Types.ObjectId, ref: 'Branch' },
    shift: { type: Schema.Types.ObjectId, ref: 'Shift' },
    date: { type: Date, required: true },
    startTime: { type: String, required: true, match: [TIME_RE, 'صيغة وقت البداية غير صحيحة'] },
    endTime: { type: String, required: true, match: [TIME_RE, 'صيغة وقت النهاية غير صحيحة'] },
    requestedMinutes: { type: Number, required: true, min: 1, max: 1440 },
    reason: { type: String, required: true, trim: true, maxlength: 500 },
    status: {
      type: String,
      enum: ['draft', 'pending', 'approved', 'rejected', 'cancelled'],
      default: 'pending',
    },
    requestedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    approvedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    approvedAt: { type: Date },
    rejectedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    rejectedAt: { type: Date },
    rejectionReason: { type: String, trim: true, maxlength: 500 },
    cancellationReason: { type: String, trim: true, maxlength: 500 },
    cancelledBy: { type: Schema.Types.ObjectId, ref: 'User' },
    cancelledAt: { type: Date },
  },
  { timestamps: true }
);

overtimeRequestSchema.index({ employee: 1, date: -1 });
overtimeRequestSchema.index({ employee: 1, status: 1, date: 1 });
overtimeRequestSchema.index({ status: 1, date: -1 });
overtimeRequestSchema.index({ employee: 1, status: 1, date: 1, endTime: 1, startTime: 1 });

export default mongoose.model<IOvertimeRequestDocument>('OvertimeRequest', overtimeRequestSchema);
