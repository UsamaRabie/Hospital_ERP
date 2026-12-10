import mongoose, { Schema, Document } from 'mongoose';
import { moneyField } from '../utils/money';

export type PayrollRecordStatus = 'calculated' | 'approved' | 'paid';

export interface ISalarySnapshot {
  baseSalary: number;
  housingAllowance: number;
  transportAllowance: number;
  otherAllowances: { code: string; label: string; amount: number }[];
  fixedDeductions: { code: string; label: string; amount: number }[];
  currency: string;
  contractNumber?: string;
}

export interface IAttendanceSummary {
  presentDays: number;
  lateDays: number;
  absentDays: number;
  halfDays: number;
  offAndHolidayDays: number;
  workedMinutes: number;
}

export interface ILeaveSummary {
  paidLeaveDays: number;
  unpaidLeaveDays: number;
}

export interface IPayrollRecordDocument extends Document {
  employee: mongoose.Types.ObjectId;
  payrollPeriod: mongoose.Types.ObjectId;
  employeeCode?: string;
  salarySnapshot: ISalarySnapshot; // FROZEN at calculation time
  attendanceSummary: IAttendanceSummary;
  leaveSummary: ILeaveSummary;
  allowances: { code: string; label: string; amount: number }[];
  deductions: { code: string; label: string; amount: number }[];
  overtimeMinutes: number;
  overtimeAmount: number;
  bonusAmount: number;
  advanceDeduction: number;
  advanceSource?: string;
  adjustmentTotal: number;
  workingDays: number;
  grossSalary: number;
  totalDeductions: number;
  netSalary: number;
  status: PayrollRecordStatus;
  calculatedAt: Date;
  calculatedBy?: mongoose.Types.ObjectId;
  approvedAt?: Date;
  approvedBy?: mongoose.Types.ObjectId;
  paidAt?: Date;
  paidBy?: mongoose.Types.ObjectId;
  financialTransaction?: mongoose.Types.ObjectId;
  reversedAt?: Date;
  reversedBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

/* One payroll row per employee per period — DB-enforced. Salary data is a
   SNAPSHOT: later salary changes never mutate historical payroll. */
const payrollRecordSchema = new Schema<IPayrollRecordDocument>(
  {
    employee: { type: Schema.Types.ObjectId, ref: 'Employee', required: true },
    payrollPeriod: { type: Schema.Types.ObjectId, ref: 'PayrollPeriod', required: true },
    employeeCode: { type: String, trim: true },
    salarySnapshot: {
      _id: false,
      baseSalary: moneyField({ min: 0 }),
      housingAllowance: moneyField({ min: 0 }),
      transportAllowance: moneyField({ min: 0 }),
      otherAllowances: [
        {
          _id: false,
          code: { type: String },
          label: { type: String },
          amount: moneyField({ min: 0 }),
        },
      ],
      fixedDeductions: [
        {
          _id: false,
          code: { type: String },
          label: { type: String },
          amount: moneyField({ min: 0 }),
        },
      ],
      currency: { type: String },
      contractNumber: { type: String },
    },
    attendanceSummary: {
      _id: false,
      presentDays: { type: Number, default: 0 },
      lateDays: { type: Number, default: 0 },
      absentDays: { type: Number, default: 0 },
      halfDays: { type: Number, default: 0 },
      offAndHolidayDays: { type: Number, default: 0 },
      workedMinutes: { type: Number, default: 0 },
    },
    leaveSummary: {
      _id: false,
      paidLeaveDays: { type: Number, default: 0 },
      unpaidLeaveDays: { type: Number, default: 0 },
    },
    allowances: [
      {
        _id: false,
        code: { type: String },
        label: { type: String },
        amount: moneyField({ min: 0 }),
      },
    ],
    deductions: [
      {
        _id: false,
        code: { type: String },
        label: { type: String },
        amount: moneyField({ min: 0 }),
      },
    ],
    overtimeMinutes: { type: Number, default: 0, min: 0 },
    overtimeAmount: moneyField({ default: 0, min: 0 }),
    bonusAmount: moneyField({ default: 0, min: 0 }),
    advanceDeduction: moneyField({ default: 0, min: 0 }),
    advanceSource: { type: String, trim: true },
    adjustmentTotal: moneyField({ default: 0 }),
    workingDays: { type: Number, default: 0, min: 0 },
    grossSalary: moneyField({ required: true, min: 0 }),
    totalDeductions: moneyField({ required: true, min: 0 }),
    netSalary: moneyField({ required: true, min: 0 }),
    status: {
      type: String,
      enum: ['calculated', 'approved', 'paid'],
      default: 'calculated',
    },
    calculatedAt: { type: Date, default: Date.now },
    calculatedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    approvedAt: { type: Date },
    approvedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    paidAt: { type: Date },
    paidBy: { type: Schema.Types.ObjectId, ref: 'User' },
    financialTransaction: { type: Schema.Types.ObjectId, ref: 'FinancialTransaction' },
    reversedAt: { type: Date },
    reversedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

payrollRecordSchema.index({ payrollPeriod: 1, employee: 1 }, { unique: true });
payrollRecordSchema.index({ employee: 1, createdAt: -1 });
payrollRecordSchema.index({ status: 1, payrollPeriod: 1 });

export default mongoose.model<IPayrollRecordDocument>('PayrollRecord', payrollRecordSchema);
