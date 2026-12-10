import mongoose, { Schema, Document } from 'mongoose';
import { moneyField } from '../utils/money';

export const BUDGET_STATUSES = ['draft', 'active', 'closed', 'cancelled'] as const;
export type BudgetStatus = (typeof BUDGET_STATUSES)[number];

export interface IProcurementBudgetDocument extends Document {
  budgetNumber: string;
  name: string;
  fiscalYear: number;
  branch?: mongoose.Types.ObjectId;
  department?: mongoose.Types.ObjectId;
  category?: string;
  currency: string;
  allocatedAmount: number;
  committedAmount: number;
  spentAmount: number;
  remainingAmount: number;
  status: BudgetStatus;
  startDate: Date;
  endDate: Date;
  createdBy: mongoose.Types.ObjectId;
  approvedBy?: mongoose.Types.ObjectId;
  approvedAt?: Date;
  notes?: string;
  createdAt: Date;
  updatedAt: Date;
}

const procurementBudgetSchema = new Schema<IProcurementBudgetDocument>(
  {
    budgetNumber: {
      type: String,
      required: [true, 'رقم الميزانية مطلوب'],
      unique: true,
      uppercase: true,
    },
    name: {
      type: String,
      required: [true, 'اسم الميزانية مطلوب'],
      trim: true,
      maxlength: [200, 'الاسم يجب ألا يتجاوز 200 حرف'],
    },
    fiscalYear: {
      type: Number,
      required: [true, 'السنة المالية مطلوبة'],
    },
    branch: { type: Schema.Types.ObjectId, ref: 'Branch' },
    department: { type: Schema.Types.ObjectId, ref: 'Department' },
    category: { type: String, trim: true, maxlength: 100 },
    currency: { type: String, default: 'SAR', maxlength: 3 },
    allocatedAmount: moneyField({ required: true, requiredMessage: 'المبلغ المخصص مطلوب', min: 0, minMessage: 'المبلغ المخصص لا يمكن أن يكون سالبًا' }),
    committedAmount: moneyField({ default: 0, min: 0 }),
    spentAmount: moneyField({ default: 0, min: 0 }),
    remainingAmount: moneyField({ default: 0 }),
    status: {
      type: String,
      enum: { values: BUDGET_STATUSES, message: 'حالة الميزانية غير صالحة' },
      default: 'draft',
      index: true,
    },
    startDate: { type: Date, required: [true, 'تاريخ البداية مطلوب'] },
    endDate: { type: Date, required: [true, 'تاريخ النهاية مطلوب'] },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    approvedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    approvedAt: { type: Date },
    notes: { type: String, trim: true, maxlength: 1000 },
  },
  { timestamps: true }
);

procurementBudgetSchema.index({ fiscalYear: 1, branch: 1, department: 1 });
procurementBudgetSchema.index({ endDate: 1 });

procurementBudgetSchema.pre('save', function (next) {
  this.remainingAmount = this.allocatedAmount - this.committedAmount - this.spentAmount;
  next();
});

const ProcurementBudget =
  (mongoose.models.ProcurementBudget as mongoose.Model<IProcurementBudgetDocument>) ||
  mongoose.model<IProcurementBudgetDocument>('ProcurementBudget', procurementBudgetSchema);

export default ProcurementBudget;
