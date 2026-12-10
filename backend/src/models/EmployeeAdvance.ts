import mongoose, { Schema, Document } from 'mongoose';
import { moneyField } from '../utils/money';

export type AdvanceStatus = 'draft' | 'pending' | 'approved' | 'rejected' | 'cancelled';

export interface IEmployeeAdvanceDocument extends Document {
  advanceNumber: string; // ADV-YYYY-NNNNNN
  employee: mongoose.Types.ObjectId;
  branch?: mongoose.Types.ObjectId;
  amount: number; // round2 — FINANCIAL
  reason: string;
  installments: number; // >0; how many payroll cycles to recover
  installmentAmount: number; // round2 amount per payroll cycle
  status: AdvanceStatus;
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

const employeeAdvanceSchema = new Schema<IEmployeeAdvanceDocument>(
  {
    advanceNumber: { type: String, required: true, unique: true, trim: true, uppercase: true },
    employee: { type: Schema.Types.ObjectId, ref: 'Employee', required: true },
    branch: { type: Schema.Types.ObjectId, ref: 'Branch' },
    amount: moneyField({ required: true, min: 1 }),
    reason: { type: String, required: true, trim: true, maxlength: 500 },
    installments: { type: Number, required: true, min: 1, max: 24 },
    installmentAmount: moneyField({ required: true, min: 0 }),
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

employeeAdvanceSchema.index({ employee: 1, status: 1, createdAt: 1 });
employeeAdvanceSchema.index({ status: 1, createdAt: -1 });
employeeAdvanceSchema.index({ employee: 1, status: 1, amount: 1 });

export default mongoose.model<IEmployeeAdvanceDocument>('EmployeeAdvance', employeeAdvanceSchema);
