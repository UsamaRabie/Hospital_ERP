import mongoose, { Schema, Document } from 'mongoose';
import { moneyField } from '../utils/money';

/* PayrollAdjustment — a manual, auditable correction applied to a payroll
   entry (PayrollRecord) before it is paid. Adjustments are additive
   (signed amounts) and are NOT recomputed out from under approval: once a
   period is approved, adjustments are locked. */

export type AdjustmentType = 'bonus' | 'deduction' | 'correction';
export type AdjustmentStatus = 'applied' | 'reverted';

export interface IPayrollAdjustmentDocument extends Document {
  employee: mongoose.Types.ObjectId;
  payrollRecord: mongoose.Types.ObjectId;
  payrollPeriod: mongoose.Types.ObjectId;
  type: AdjustmentType;
  amount: number; // signed: positive = add to net, negative = reduce net
  label: string;
  reason: string;
  status: AdjustmentStatus;
  createdBy: mongoose.Types.ObjectId;
  revertedBy?: mongoose.Types.ObjectId;
  revertedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const payrollAdjustmentSchema = new Schema<IPayrollAdjustmentDocument>(
  {
    employee: { type: Schema.Types.ObjectId, ref: 'Employee', required: true },
    payrollRecord: { type: Schema.Types.ObjectId, ref: 'PayrollRecord', required: true },
    payrollPeriod: { type: Schema.Types.ObjectId, ref: 'PayrollPeriod', required: true },
    type: {
      type: String,
      enum: ['bonus', 'deduction', 'correction'],
      required: true,
    },
    amount: moneyField({ required: true }),
    label: { type: String, required: true, trim: true, maxlength: 120 },
    reason: { type: String, required: true, trim: true, maxlength: 500 },
    status: {
      type: String,
      enum: ['applied', 'reverted'],
      default: 'applied',
    },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    revertedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    revertedAt: { type: Date },
  },
  { timestamps: true }
);

payrollAdjustmentSchema.index({ payrollRecord: 1, status: 1 });
payrollAdjustmentSchema.index({ payrollPeriod: 1, status: 1 });
payrollAdjustmentSchema.index({ employee: 1, status: 1 });

export default mongoose.model<IPayrollAdjustmentDocument>('PayrollAdjustment', payrollAdjustmentSchema);
