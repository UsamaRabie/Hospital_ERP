import mongoose, { Schema, Document } from 'mongoose';
import { moneyField } from '../utils/money';

export interface ISalaryConfigDocument extends Document {
  employee: mongoose.Types.ObjectId;
  baseSalary: number; // round2 — FINANCIAL
  housingAllowance: number;
  transportAllowance: number;
  otherAllowances: { code: string; label: string; amount: number }[];
  fixedDeductions: { code: string; label: string; amount: number }[];
  effectiveFrom: Date;
  effectiveTo?: Date;
  currency: string;
  createdBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

/* Salary CONFIGURATION is the versioned source of truth for what an employee
   is paid. Payroll records SNAPSHOT it — they never re-read it retroactively.
   Historical configs keep effectiveTo set when superseded (range semantics). */
const salaryConfigSchema = new Schema<ISalaryConfigDocument>(
  {
    employee: { type: Schema.Types.ObjectId, ref: 'Employee', required: true },
    baseSalary: moneyField({ required: true, min: 0 }),
    housingAllowance: moneyField({ default: 0, min: 0 }),
    transportAllowance: moneyField({ default: 0, min: 0 }),
    otherAllowances: [
      {
        _id: false,
        code: { type: String, trim: true, maxlength: 40 },
        label: { type: String, trim: true, maxlength: 150 },
        amount: moneyField({ min: 0 }),
      },
    ],
    fixedDeductions: [
      {
        _id: false,
        code: { type: String, trim: true, maxlength: 40 },
        label: { type: String, trim: true, maxlength: 150 },
        amount: moneyField({ min: 0 }),
      },
    ],
    effectiveFrom: { type: Date, required: true },
    effectiveTo: { type: Date },
    currency: { type: String, default: 'SAR', trim: true, uppercase: true, maxlength: 3 },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);

salaryConfigSchema.index({ employee: 1, effectiveFrom: -1 });
salaryConfigSchema.index({ employee: 1, effectiveTo: 1 });

export default mongoose.model<ISalaryConfigDocument>('SalaryConfig', salaryConfigSchema);
