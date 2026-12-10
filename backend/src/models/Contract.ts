import mongoose, { Schema, Document } from 'mongoose';
import { moneyField } from '../utils/money';

export type ContractType = 'permanent' | 'temporary' | 'probation' | 'part_time' | 'contract';
export type ContractStatus = 'draft' | 'active' | 'expired' | 'terminated' | 'cancelled';

export type EmploymentType = 'full_time' | 'part_time' | 'contract' | 'temporary';

export interface IAllowance {
  code: string;
  label: string;
  amount: number; // round2 monthly
}

export interface IContractAmendment {
  amendmentNumber: string;
  type: 'renewal' | 'adjustment' | 'promotion' | 'transfer';
  reason?: string;
  oldEndDate?: Date;
  newEndDate?: Date;
  oldBaseSalary?: number;
  newBaseSalary?: number;
  changedBy: mongoose.Types.ObjectId;
  changedAt: Date;
  notes?: string;
}

export interface IDeductionConfig {
  code: string;
  label: string;
  amount: number; // round2 monthly fixed component
}

export interface IContractDocument extends Document {
  employee: mongoose.Types.ObjectId;
  contractNumber: string;
  contractType: ContractType;
  employmentType: EmploymentType;
  startDate: Date;
  endDate?: Date; // open-ended when absent
  probationEndDate?: Date;
  noticePeriodDays: number;
  renewalDate?: Date;
  status: ContractStatus;
  baseSalary: number; // round2 — FINANCIAL
  allowances: IAllowance[];
  deductions: IDeductionConfig[];
  workingHoursPerWeek: number;
  workingDaysPerWeek: number;
  branch?: mongoose.Types.ObjectId;
  department?: mongoose.Types.ObjectId;
  currency: string;
  notes?: string;
  createdBy: mongoose.Types.ObjectId;
  approvedBy?: mongoose.Types.ObjectId;
  approvedAt?: Date;
  terminatedAt?: Date;
  terminationReason?: string;
  amendments: IContractAmendment[];
  updatedBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const contractSchema = new Schema<IContractDocument>(
  {
    employee: { type: Schema.Types.ObjectId, ref: 'Employee', required: true },
    contractNumber: { type: String, required: true, unique: true, trim: true, uppercase: true },
    contractType: {
      type: String,
      enum: ['permanent', 'temporary', 'probation', 'part_time', 'contract'],
      required: true,
    },
    employmentType: {
      type: String,
      enum: ['full_time', 'part_time', 'contract', 'temporary'],
      default: 'full_time',
    },
    startDate: { type: Date, required: true },
    endDate: { type: Date },
    probationEndDate: { type: Date },
    noticePeriodDays: { type: Number, min: 0, max: 365, default: 0 },
    renewalDate: { type: Date },
    status: {
      type: String,
      enum: ['draft', 'active', 'expired', 'terminated', 'cancelled'],
      default: 'draft',
    },
    baseSalary: moneyField({ required: true, min: 0 }),
    allowances: [
      {
        _id: false,
        code: { type: String, trim: true, maxlength: 40 },
        label: { type: String, trim: true, maxlength: 150 },
        amount: moneyField({ min: 0 }),
      },
    ],
    deductions: [
      {
        _id: false,
        code: { type: String, trim: true, maxlength: 40 },
        label: { type: String, trim: true, maxlength: 150 },
        amount: moneyField({ min: 0 }),
      },
    ],
    workingHoursPerWeek: { type: Number, min: 1, max: 60, default: 40 },
    workingDaysPerWeek: { type: Number, min: 1, max: 7, default: 5 },
    branch: { type: Schema.Types.ObjectId, ref: 'Branch' },
    department: { type: Schema.Types.ObjectId, ref: 'Department' },
    currency: { type: String, default: 'SAR' },
    amendments: [
      {
        _id: false,
        amendmentNumber: { type: String, trim: true, uppercase: true },
        type: {
          type: String,
          enum: ['renewal', 'adjustment', 'promotion', 'transfer'],
          required: true,
        },
        reason: { type: String, trim: true, maxlength: 500 },
        oldEndDate: { type: Date },
        newEndDate: { type: Date },
        oldBaseSalary: moneyField({ min: 0 }),
        newBaseSalary: moneyField({ min: 0 }),
        changedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
        changedAt: { type: Date, default: Date.now },
        notes: { type: String, trim: true, maxlength: 500 },
      },
    ],
    notes: { type: String, trim: true, maxlength: 1000 },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    approvedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    approvedAt: { type: Date },
    terminatedAt: { type: Date },
    terminationReason: { type: String, trim: true, maxlength: 500 },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

contractSchema.index({ employee: 1, status: 1 });
contractSchema.index({ employee: 1, startDate: -1 });
/* DB-level guarantee: at most ONE active contract per employee ever.
   Range overlap of draft/future contracts stays service-validated. */
contractSchema.index(
  { employee: 1 },
  { unique: true, partialFilterExpression: { status: 'active' } }
);

export default mongoose.model<IContractDocument>('Contract', contractSchema);
