import mongoose, { Schema, Document } from 'mongoose';

export interface ILeaveTypeDocument extends Document {
  code: string;
  name: string;
  paid: boolean;
  requiresApproval: boolean;
  maxDays?: number;
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const leaveTypeSchema = new Schema<ILeaveTypeDocument>(
  {
    code: { type: String, required: true, unique: true, trim: true, lowercase: true, maxlength: 30 },
    name: { type: String, required: true, trim: true, maxlength: 150 },
    paid: { type: Boolean, default: false },
    requiresApproval: { type: Boolean, default: true },
    maxDays: { type: Number, min: 1 },
    active: { type: Boolean, default: true },
  },
  { timestamps: true }
);

export default mongoose.model<ILeaveTypeDocument>('LeaveType', leaveTypeSchema);
