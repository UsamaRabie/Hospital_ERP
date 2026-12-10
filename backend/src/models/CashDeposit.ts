import mongoose, { Schema, Document } from 'mongoose';
import { moneyField } from '../utils/money';

export type CashDepositStatus = 'pending' | 'confirmed' | 'rejected';

export interface ICashDepositDocument extends Document {
  depositNumber: string;
  drawer: mongoose.Types.ObjectId;
  session?: mongoose.Types.ObjectId;
  treasuryAccount: mongoose.Types.ObjectId;
  amount: number;
  currency: string;
  depositDate: Date;
  bankReference?: string;
  depositSlip?: string;
  depositedBy: mongoose.Types.ObjectId;
  confirmedBy?: mongoose.Types.ObjectId;
  confirmedAt?: Date;
  rejectedBy?: mongoose.Types.ObjectId;
  rejectedAt?: Date;
  rejectionReason?: string;
  status: CashDepositStatus;
  postedToGl?: boolean;
  journalEntry?: mongoose.Types.ObjectId;
  notes?: string;
  createdBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const cashDepositSchema = new Schema<ICashDepositDocument>(
  {
    depositNumber: { type: String, required: true, unique: true },
    drawer: { type: Schema.Types.ObjectId, ref: 'CashDrawer', required: true, index: true },
    session: { type: Schema.Types.ObjectId, ref: 'CashierSession' },
    treasuryAccount: { type: Schema.Types.ObjectId, ref: 'TreasuryAccount', required: true },
    amount: moneyField({ required: true, min: 0.01 }),
    currency: { type: String, enum: ['EGP', 'SAR', 'USD'], default: 'SAR' },
    depositDate: { type: Date, default: Date.now },
    bankReference: { type: String, trim: true, maxlength: 100 },
    depositSlip: { type: String, trim: true, maxlength: 200 },
    depositedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    confirmedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    confirmedAt: { type: Date },
    rejectedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    rejectedAt: { type: Date },
    rejectionReason: { type: String, trim: true, maxlength: 500 },
    status: { type: String, enum: ['pending', 'confirmed', 'rejected'], default: 'pending' },
    postedToGl: { type: Boolean, default: false },
    journalEntry: { type: Schema.Types.ObjectId, ref: 'JournalEntry' },
    notes: { type: String, trim: true, maxlength: 500 },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

cashDepositSchema.index({ drawer: 1, depositDate: -1 });
cashDepositSchema.index({ status: 1 });

export default mongoose.model<ICashDepositDocument>('CashDeposit', cashDepositSchema);
