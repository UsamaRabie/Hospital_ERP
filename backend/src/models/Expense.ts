import mongoose, { Schema, Document } from 'mongoose';
import { decimalJson } from './plugins/decimalJson';
import { moneyField } from '../utils/money';

export type ExpenseStatus = 'draft' | 'pending_approval' | 'approved' | 'rejected' | 'paid' | 'reversed';
export type ExpenseCategory = 'operational' | 'salary' | 'procurement' | 'utilities' | 'maintenance' | 'marketing' | 'insurance' | 'tax' | 'other';

export interface IExpenseDocument extends Document {
  expenseNumber: string;
  title: string;
  titleAr?: string;
  description?: string;
  category: ExpenseCategory;
  amount: number;
  taxAmount: number;
  totalAmount: number;
  currency: string;
  department?: mongoose.Types.ObjectId;
  branch?: mongoose.Types.ObjectId;
  supplier?: mongoose.Types.ObjectId;
  invoiceRef?: string;
  expenseDate: Date;
  dueDate?: Date;
  paymentMethod: string;
  status: ExpenseStatus;
  priority: 'low' | 'medium' | 'high' | 'urgent';
  requestedBy: mongoose.Types.ObjectId;
  approvedBy?: mongoose.Types.ObjectId;
  approvedAt?: Date;
  rejectedBy?: mongoose.Types.ObjectId;
  rejectedAt?: Date;
  rejectionReason?: string;
  paidBy?: mongoose.Types.ObjectId;
  paidAt?: Date;
  paymentReference?: string;
  reversedBy?: mongoose.Types.ObjectId;
  reversedAt?: Date;
  reversalReason?: string;
  attachedDocuments?: string[];
  tags?: string[];
  postedToGl?: boolean;
  journalEntry?: mongoose.Types.ObjectId;
  financialTransaction?: mongoose.Types.ObjectId;
  createdBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const expenseSchema = new Schema<IExpenseDocument>(
  {
    expenseNumber: { type: String, required: true, unique: true },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    titleAr: { type: String, trim: true, maxlength: 200 },
    description: { type: String, trim: true, maxlength: 1000 },
    category: {
      type: String,
      enum: ['operational', 'salary', 'procurement', 'utilities', 'maintenance', 'marketing', 'insurance', 'tax', 'other'],
      required: true,
      index: true,
    },
    amount: moneyField({ required: true, min: 0.01 }),
    taxAmount: moneyField({ default: 0, min: 0 }),
    totalAmount: moneyField({ required: true, min: 0.01 }),
    currency: { type: String, enum: ['EGP', 'SAR', 'USD'], default: 'SAR' },
    department: { type: Schema.Types.ObjectId, ref: 'Department' },
    branch: { type: Schema.Types.ObjectId, ref: 'Branch' },
    supplier: { type: Schema.Types.ObjectId, ref: 'Supplier' },
    invoiceRef: { type: String, trim: true, maxlength: 100 },
    expenseDate: { type: Date, default: Date.now },
    dueDate: { type: Date },
    paymentMethod: { type: String, enum: ['cash', 'card', 'bank_transfer', 'check', 'other'], default: 'cash' },
    status: {
      type: String,
      enum: ['draft', 'pending_approval', 'approved', 'rejected', 'paid', 'reversed'],
      default: 'draft',
      index: true,
    },
    priority: { type: String, enum: ['low', 'medium', 'high', 'urgent'], default: 'medium' },
    requestedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    approvedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    approvedAt: { type: Date },
    rejectedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    rejectedAt: { type: Date },
    rejectionReason: { type: String, trim: true, maxlength: 500 },
    paidBy: { type: Schema.Types.ObjectId, ref: 'User' },
    paidAt: { type: Date },
    paymentReference: { type: String, trim: true, maxlength: 100 },
    reversedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    reversedAt: { type: Date },
    reversalReason: { type: String, trim: true, maxlength: 500 },
    attachedDocuments: [{ type: String }],
    tags: [{ type: String, trim: true }],
    postedToGl: { type: Boolean, default: false },
    journalEntry: { type: Schema.Types.ObjectId, ref: 'JournalEntry' },
    financialTransaction: { type: Schema.Types.ObjectId, ref: 'FinancialTransaction' },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

expenseSchema.index({ status: 1, category: 1 });
expenseSchema.index({ requestedBy: 1 });
expenseSchema.index({ department: 1, status: 1 });
expenseSchema.index({ supplier: 1 });
expenseSchema.index({ expenseDate: -1 });
expenseSchema.index({ createdAt: -1 });

decimalJson(expenseSchema);

export default mongoose.model<IExpenseDocument>('Expense', expenseSchema);
