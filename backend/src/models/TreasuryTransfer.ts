import mongoose, { Schema, Document } from 'mongoose';
import { moneyField } from '../utils/money';

export type TreasuryTransferStatus = 'pending' | 'approved' | 'completed' | 'rejected' | 'cancelled';

export interface ITreasuryTransferDocument extends Document {
  transferNumber: string;
  fromAccount: mongoose.Types.ObjectId;
  toAccount: mongoose.Types.ObjectId;
  amount: number;
  currency: string;
  transferDate: Date;
  status: TreasuryTransferStatus;
  purpose?: string;
  approvedBy?: mongoose.Types.ObjectId;
  approvedAt?: Date;
  completedBy?: mongoose.Types.ObjectId;
  completedAt?: Date;
  rejectedBy?: mongoose.Types.ObjectId;
  rejectedAt?: Date;
  rejectionReason?: string;
  cancelledBy?: mongoose.Types.ObjectId;
  cancelledAt?: Date;
  cancellationReason?: string;
  bankReference?: string;
  postedToGl?: boolean;
  journalEntry?: mongoose.Types.ObjectId;
  notes?: string;
  createdBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const treasuryTransferSchema = new Schema<ITreasuryTransferDocument>(
  {
    transferNumber: { type: String, required: true, unique: true },
    fromAccount: { type: Schema.Types.ObjectId, ref: 'TreasuryAccount', required: true, index: true },
    toAccount: { type: Schema.Types.ObjectId, ref: 'TreasuryAccount', required: true, index: true },
    amount: moneyField({ required: true, min: 0.01 }),
    currency: { type: String, enum: ['EGP', 'SAR', 'USD'], default: 'SAR' },
    transferDate: { type: Date, default: Date.now },
    status: {
      type: String,
      enum: ['pending', 'approved', 'completed', 'rejected', 'cancelled'],
      default: 'pending',
      index: true,
    },
    purpose: { type: String, trim: true, maxlength: 300 },
    approvedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    approvedAt: { type: Date },
    completedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    completedAt: { type: Date },
    rejectedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    rejectedAt: { type: Date },
    rejectionReason: { type: String, trim: true, maxlength: 500 },
    cancelledBy: { type: Schema.Types.ObjectId, ref: 'User' },
    cancelledAt: { type: Date },
    cancellationReason: { type: String, trim: true, maxlength: 500 },
    bankReference: { type: String, trim: true, maxlength: 100 },
    postedToGl: { type: Boolean, default: false },
    journalEntry: { type: Schema.Types.ObjectId, ref: 'JournalEntry' },
    notes: { type: String, trim: true, maxlength: 500 },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

treasuryTransferSchema.index({ fromAccount: 1, transferDate: -1 });
treasuryTransferSchema.index({ toAccount: 1, transferDate: -1 });

export default mongoose.model<ITreasuryTransferDocument>('TreasuryTransfer', treasuryTransferSchema);
