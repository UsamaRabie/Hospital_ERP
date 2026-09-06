import mongoose, { Schema, Document } from 'mongoose';

export interface ILeaveBalanceDocument extends Document {
  employee: mongoose.Types.ObjectId;
  leaveType: mongoose.Types.ObjectId;
  year: number;
  allocatedDays: number;
  usedDays: number;
  pendingDays: number; // reserved by pending requests — released on reject/cancel
  carryOverDays: number;
  createdBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

/* remainingDays is DERIVED (allocated + carryOver − used − pending) and is
   NEVER a stored client-editable value. All mutations are guarded atomic
   $inc operations so concurrent approvals can never overdraw. */
const leaveBalanceSchema = new Schema<ILeaveBalanceDocument>(
  {
    employee: { type: Schema.Types.ObjectId, ref: 'Employee', required: true },
    leaveType: { type: Schema.Types.ObjectId, ref: 'LeaveType', required: true },
    year: { type: Number, required: true, min: 2000, max: 2100 },
    allocatedDays: { type: Number, default: 0, min: 0 },
    usedDays: { type: Number, default: 0, min: 0 },
    pendingDays: { type: Number, default: 0, min: 0 },
    carryOverDays: { type: Number, default: 0, min: 0 },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

leaveBalanceSchema.index({ employee: 1, leaveType: 1, year: 1 }, { unique: true });
leaveBalanceSchema.index({ employee: 1, year: 1 });

export default mongoose.model<ILeaveBalanceDocument>('LeaveBalance', leaveBalanceSchema);
