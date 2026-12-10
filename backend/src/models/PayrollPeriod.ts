import mongoose, { Schema, Document } from 'mongoose';
import { moneyField } from '../utils/money';

export type PayrollPeriodStatus =
  | 'draft'
  | 'open'
  | 'processing'
  | 'calculated'
  | 'approved'
  | 'posted'
  | 'paid'
  | 'closed';

export interface IPayrollPeriodTotals {
  employeeCount: number;
  grossTotal: number;
  deductionTotal: number;
  netTotal: number;
}

export interface IPayrollPeriodDocument extends Document {
  periodNumber: string; // PAYROLL-YYYY-NNNNNN
  name?: string;
  nameAr?: string;
  from: Date; // date-only inclusive
  to: Date; // date-only inclusive
  status: PayrollPeriodStatus;
  branch?: mongoose.Types.ObjectId;
  paymentDate?: Date;
  totals: IPayrollPeriodTotals;
  notes?: string;
  createdBy: mongoose.Types.ObjectId;
  approvedBy?: mongoose.Types.ObjectId;
  approvedAt?: Date;
  paidAt?: Date;
  paidBy?: mongoose.Types.ObjectId;
  postedAt?: Date;
  postedBy?: mongoose.Types.ObjectId;
  journalEntry?: mongoose.Types.ObjectId;
  lockedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const payrollPeriodSchema = new Schema<IPayrollPeriodDocument>(
  {
    periodNumber: { type: String, required: true, unique: true, trim: true, uppercase: true },
    name: { type: String, trim: true, maxlength: 120 },
    nameAr: { type: String, trim: true, maxlength: 120 },
    from: { type: Date, required: true },
    to: { type: Date, required: true },
    status: {
      type: String,
      enum: ['draft', 'open', 'processing', 'calculated', 'approved', 'posted', 'paid', 'closed'],
      default: 'draft',
    },
    branch: { type: Schema.Types.ObjectId, ref: 'Branch' },
    paymentDate: { type: Date },
    totals: {
      _id: false,
      employeeCount: { type: Number, default: 0 },
      grossTotal: moneyField({ default: 0, min: 0 }),
      deductionTotal: moneyField({ default: 0, min: 0 }),
      netTotal: moneyField({ default: 0, min: 0 }),
    },
    notes: { type: String, trim: true, maxlength: 500 },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    approvedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    approvedAt: { type: Date },
    paidAt: { type: Date },
    paidBy: { type: Schema.Types.ObjectId, ref: 'User' },
    postedAt: { type: Date },
    postedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    journalEntry: { type: Schema.Types.ObjectId, ref: 'JournalEntry' },
    lockedAt: { type: Date },
  },
  { timestamps: true }
);

/* Exact-duplicate windows are always a race artifact — reject at the DB */
payrollPeriodSchema.index({ from: 1, to: 1 }, { unique: true });
payrollPeriodSchema.index({ status: 1 });
payrollPeriodSchema.index({ branch: 1, from: 1, to: 1 });

export default mongoose.model<IPayrollPeriodDocument>('PayrollPeriod', payrollPeriodSchema);
