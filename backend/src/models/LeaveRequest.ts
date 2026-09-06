import mongoose, { Schema, Document } from 'mongoose';

export type LeaveStatus = 'draft' | 'pending' | 'approved' | 'rejected' | 'cancelled';

export interface ILeaveDayBreakdown {
  calendarDays: number;
  holidaysExcluded: number;
  offDaysExcluded: number;
  chargedDays: number;
}

export interface ILeaveRequestDocument extends Document {
  employee: mongoose.Types.ObjectId;
  leaveType: mongoose.Types.ObjectId;
  year: number; // charge year — start date's year
  startDate: Date;
  endDate: Date;
  requestedDays: number; // server-computed charged days
  breakdown?: ILeaveDayBreakdown;
  paid: boolean; // snapshot of leave type at request time
  reason: string;
  status: LeaveStatus;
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

const leaveRequestSchema = new Schema<ILeaveRequestDocument>(
  {
    employee: { type: Schema.Types.ObjectId, ref: 'Employee', required: true },
    leaveType: { type: Schema.Types.ObjectId, ref: 'LeaveType', required: true },
    year: { type: Number, required: true },
    startDate: { type: Date, required: true },
    endDate: { type: Date, required: true },
    requestedDays: { type: Number, required: true, min: 1 },
    breakdown: {
      _id: false,
      calendarDays: { type: Number },
      holidaysExcluded: { type: Number },
      offDaysExcluded: { type: Number },
      chargedDays: { type: Number },
    },
    paid: { type: Boolean, default: false },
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

leaveRequestSchema.index({ employee: 1, startDate: -1 });
leaveRequestSchema.index({ employee: 1, status: 1, startDate: 1 });
leaveRequestSchema.index({ status: 1, startDate: -1 });
/* Overlap guard for APPROVED leave: at most one approved request per employee
   can cover any instant is not expressible natively — the service re-checks
   overlap inside approval and db-integrity detects violations. This index
   makes that check an index-bounded range scan. */
leaveRequestSchema.index({ employee: 1, status: 1, endDate: 1, startDate: 1 });

export default mongoose.model<ILeaveRequestDocument>('LeaveRequest', leaveRequestSchema);
