import mongoose, { Schema, Document } from 'mongoose';
import { moneyField } from '../utils/money';

export type CashMovementType =
  | 'collection'
  | 'petty_cash'
  | 'deposit'
  | 'transfer_in'
  | 'transfer_out'
  | 'reversal'
  | 'adjustment'
  | 'expense_payment';

export interface ICashMovementDocument extends Document {
  movementNumber: string;
  movementType: CashMovementType;
  drawer: mongoose.Types.ObjectId;
  session: mongoose.Types.ObjectId;
  amount: number;
  currency: string;
  description?: string;
  referenceModel?: string;
  referenceId?: mongoose.Types.ObjectId;
  counterpartyDrawer?: mongoose.Types.ObjectId;
  payment?: mongoose.Types.ObjectId;
  invoice?: mongoose.Types.ObjectId;
  expense?: mongoose.Types.ObjectId;
  patient?: mongoose.Types.ObjectId;
  doctor?: mongoose.Types.ObjectId;
  department?: mongoose.Types.ObjectId;
  branch?: mongoose.Types.ObjectId;
  idempotencyKey?: string;
  reversedBy?: mongoose.Types.ObjectId;
  reversalReason?: string;
  reversedAt?: Date;
  postedToGl?: boolean;
  journalEntry?: mongoose.Types.ObjectId;
  createdBy?: mongoose.Types.ObjectId;
  createdAt: Date;
}

const cashMovementSchema = new Schema<ICashMovementDocument>({
  movementNumber: { type: String, required: true, unique: true },
  movementType: {
    type: String,
    enum: ['collection', 'petty_cash', 'deposit', 'transfer_in', 'transfer_out', 'reversal', 'adjustment', 'expense_payment'],
    required: true,
    index: true,
  },
  drawer: { type: Schema.Types.ObjectId, ref: 'CashDrawer', required: true, index: true },
  session: { type: Schema.Types.ObjectId, ref: 'CashierSession', required: true, index: true },
  amount: moneyField({ required: true, min: 0.01 }),
  currency: { type: String, enum: ['EGP', 'SAR', 'USD'], default: 'SAR' },
  description: { type: String, trim: true, maxlength: 500 },
  referenceModel: { type: String, trim: true },
  referenceId: { type: Schema.Types.ObjectId },
  counterpartyDrawer: { type: Schema.Types.ObjectId, ref: 'CashDrawer' },
  payment: { type: Schema.Types.ObjectId, ref: 'Payment' },
  invoice: { type: Schema.Types.ObjectId, ref: 'Invoice' },
  expense: { type: Schema.Types.ObjectId, ref: 'Expense' },
  patient: { type: Schema.Types.ObjectId, ref: 'Patient' },
  doctor: { type: Schema.Types.ObjectId, ref: 'Doctor' },
  department: { type: Schema.Types.ObjectId, ref: 'Department' },
  branch: { type: Schema.Types.ObjectId, ref: 'Branch' },
  idempotencyKey: { type: String, trim: true, maxlength: 100, unique: true, sparse: true },
  reversedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  reversalReason: { type: String, trim: true, maxlength: 500 },
  reversedAt: { type: Date },
  postedToGl: { type: Boolean, default: false },
  journalEntry: { type: Schema.Types.ObjectId, ref: 'JournalEntry' },
  createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
  createdAt: { type: Date, default: Date.now },
});

cashMovementSchema.index({ drawer: 1, createdAt: -1 });
cashMovementSchema.index({ session: 1, movementType: 1 });
cashMovementSchema.index({ movementType: 1, createdAt: -1 });
cashMovementSchema.index({ payment: 1 }, { unique: true, sparse: true });
cashMovementSchema.index({ invoice: 1 }, { unique: true, sparse: true });

export default mongoose.model<ICashMovementDocument>('CashMovement', cashMovementSchema);
