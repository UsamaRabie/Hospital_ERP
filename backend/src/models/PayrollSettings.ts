import mongoose, { Schema, Document } from 'mongoose';

/* PayrollSettings — hospital-wide configurable payroll rules.
   These feed the PURE rules object consumed by computePayroll (payrollMath).
   A single singleton-ish document; toggles absent means defaults. */

export interface IPayrollSettingsDocument extends Document {
  /* absence / leave deduction rules (computePayroll defaults) */
  expectedWorkingDays: number; // default divisor (default 30)
  absenceDeductionEnabled: boolean;
  unpaidLeaveDeductionEnabled: boolean;
  lateDeductionPerOccurrence: number | null; // null = disabled
  /* overtime rules */
  overtimeRate: number; // multiplier applied to base hourly rate (default 1.25)
  overtimeEnabled: boolean;
  /* advance recovery rules (applied each payroll cycle per approved advance) */
  advanceRecoveryEnabled: boolean;
  benefitAccount: string; // deduction account id (glass for the employee's own pay line)
  /* default currency */
  currency: string;
  updatedBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const payrollSettingsSchema = new Schema<IPayrollSettingsDocument>(
  {
    expectedWorkingDays: { type: Number, default: 30, min: 1, max: 31 },
    absenceDeductionEnabled: { type: Boolean, default: true },
    unpaidLeaveDeductionEnabled: { type: Boolean, default: true },
    lateDeductionPerOccurrence: { type: Number, default: null, min: 0 },
    overtimeRate: { type: Number, default: 1.25, min: 0.5, max: 5 },
    overtimeEnabled: { type: Boolean, default: true },
    advanceRecoveryEnabled: { type: Boolean, default: true },
    benefitAccount: { type: String, trim: true, default: '' },
    currency: { type: String, default: 'SAR' },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

export default mongoose.model<IPayrollSettingsDocument>('PayrollSettings', payrollSettingsSchema);
