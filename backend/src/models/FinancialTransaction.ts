import mongoose, { Schema, Document } from 'mongoose';
import { decimalJson } from './plugins/decimalJson';
import { moneyField } from '../utils/money';

export interface IFinancialTransactionDocument extends Document {
  type: 'revenue' | 'expense' | 'collection' | 'collection_reversal';
  amount: number;
  source:
    | 'appointment'
    | 'invoice'
    | 'manual_revenue'
    | 'salary'
    | 'operational'
    | 'payment'
    | 'payment_reversal'
    | 'inventory_purchase'
    | 'cash_deposit'
    | 'treasury_transfer'
    | 'expense'
    | 'expense_payment'
    | 'cash_movement'
    | 'other';
  appointment?: mongoose.Types.ObjectId;
  expense?: mongoose.Types.ObjectId;
  salary?: mongoose.Types.ObjectId;
  payroll?: mongoose.Types.ObjectId;
  /* Cash actually collected against an invoice (type: 'collection'). */
  payment?: mongoose.Types.ObjectId;
  reversedPayment?: mongoose.Types.ObjectId;
  invoice?: mongoose.Types.ObjectId;
  /* Phase 9: payable anchor — one expense tx per posted GoodsReceipt */
  goodsReceipt?: mongoose.Types.ObjectId;
  supplier?: mongoose.Types.ObjectId;
  patient?: mongoose.Types.ObjectId;
  doctor?: mongoose.Types.ObjectId;
  department?: mongoose.Types.ObjectId;
  specialty?: mongoose.Types.ObjectId;
  branch?: mongoose.Types.ObjectId;
  transactionDate: Date;
  description?: string;
  createdBy?: mongoose.Types.ObjectId;
  createdAt: Date;
}

const financialTransactionSchema = new Schema<IFinancialTransactionDocument>({
  type: {
    type: String,
    enum: ['revenue', 'expense', 'collection', 'collection_reversal'],
    required: true,
  },
  amount: moneyField({ required: true, min: 0 }),
  source: {
    type: String,
    enum: ['appointment', 'invoice', 'manual_revenue', 'salary', 'operational', 'payment', 'payment_reversal', 'inventory_purchase', 'cash_deposit', 'treasury_transfer', 'expense', 'expense_payment', 'cash_movement', 'other'],
    required: true,
  },
  appointment: { type: Schema.Types.ObjectId, ref: 'Appointment' },
  expense: { type: Schema.Types.ObjectId, ref: 'Expense' },
  salary: { type: Schema.Types.ObjectId, ref: 'Salary' },
  payroll: { type: Schema.Types.ObjectId, ref: 'PayrollRecord' },
  goodsReceipt: { type: Schema.Types.ObjectId, ref: 'GoodsReceipt' },
  supplier: { type: Schema.Types.ObjectId, ref: 'Supplier' },
  /* Idempotency anchor for payment collections: one tx per payment ever */
  payment: { type: Schema.Types.ObjectId, ref: 'Payment' },
  /* Idempotency anchor for controlled reversals: at most one reversal tx per payment */
  reversedPayment: { type: Schema.Types.ObjectId, ref: 'Payment' },
  invoice: { type: Schema.Types.ObjectId, ref: 'Invoice' },
  patient: { type: Schema.Types.ObjectId, ref: 'Patient' },
  doctor: { type: Schema.Types.ObjectId, ref: 'Doctor' },
  department: { type: Schema.Types.ObjectId, ref: 'Department' },
  specialty: { type: Schema.Types.ObjectId, ref: 'Specialty' },
  branch: { type: Schema.Types.ObjectId, ref: 'Branch' },
  transactionDate: { type: Date, default: Date.now },
  description: { type: String, trim: true, maxlength: 500 },
  createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
});

financialTransactionSchema.index({ type: 1, transactionDate: -1 });
financialTransactionSchema.index({ source: 1 });
financialTransactionSchema.index({ appointment: 1 }, { unique: true, sparse: true });
/* One accrual entry per invoice. Collections also carry `invoice`, so the
   uniqueness is scoped to revenue rows only. */
financialTransactionSchema.index(
  { invoice: 1 },
  { unique: true, partialFilterExpression: { type: 'revenue' } }
);
financialTransactionSchema.index({ payment: 1 }, { unique: true, sparse: true });
financialTransactionSchema.index({ reversedPayment: 1 }, { unique: true, sparse: true });
financialTransactionSchema.index({ payroll: 1 }, { unique: true, sparse: true });
financialTransactionSchema.index({ goodsReceipt: 1 }, { unique: true, sparse: true });
/* analytics breakdowns (revenue-by-department/doctor over date ranges) */
financialTransactionSchema.index({ department: 1, transactionDate: -1 });
financialTransactionSchema.index({ doctor: 1, transactionDate: -1 });

decimalJson(financialTransactionSchema);

export default mongoose.model<IFinancialTransactionDocument>('FinancialTransaction', financialTransactionSchema);
