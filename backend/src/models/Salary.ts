import mongoose, { Schema, Document } from 'mongoose';
import { moneyField } from '../utils/money';

export interface ISalaryDocument extends Document {
  employee: mongoose.Types.ObjectId;
  month: number; // 1-12
  year: number;
  baseAmount: number;
  bonuses: number;
  deductions: number;
  netAmount: number;
  paymentStatus: 'pending' | 'paid';
  paidDate?: Date;
  paymentMethod?: 'cash' | 'bank_transfer' | 'cheque';
  notes?: string;
  createdBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const salarySchema = new Schema<ISalaryDocument>(
  {
    employee: {
      type: Schema.Types.ObjectId,
      ref: 'Employee',
      required: [true, 'الموظف مطلوب'],
      index: true,
    },
    month: { type: Number, required: true, min: 1, max: 12 },
    year: { type: Number, required: true },
    baseAmount: moneyField({ required: true, min: 0 }),
    bonuses: moneyField({ default: 0, min: 0 }),
    deductions: moneyField({ default: 0, min: 0 }),
    netAmount: moneyField({ required: true, min: 0 }),
    paymentStatus: { type: String, enum: ['pending', 'paid'], default: 'pending' },
    paidDate: { type: Date },
    paymentMethod: { type: String, enum: ['cash', 'bank_transfer', 'cheque'] },
    notes: { type: String, trim: true, maxlength: 500 },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

salarySchema.index({ employee: 1, month: 1, year: 1 }, { unique: true });
salarySchema.index({ paymentStatus: 1, year: 1, month: 1 });

export default mongoose.model<ISalaryDocument>('Salary', salarySchema);
