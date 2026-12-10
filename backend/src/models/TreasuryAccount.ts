import mongoose, { Schema, Document } from 'mongoose';
import { moneyField } from '../utils/money';

export type TreasuryAccountType = 'bank' | 'cash_vault' | 'investment' | 'other';

export interface ITreasuryAccountDocument extends Document {
  accountNumber: string;
  accountName: string;
  nameAr?: string;
  type: TreasuryAccountType;
  bankName?: string;
  bankBranch?: string;
  iban?: string;
  currency: string;
  balance: number;
  glAccount: mongoose.Types.ObjectId;
  branch?: mongoose.Types.ObjectId;
  isActive: boolean;
  isDefault: boolean;
  notes?: string;
  createdBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const treasuryAccountSchema = new Schema<ITreasuryAccountDocument>(
  {
    accountNumber: { type: String, required: true, unique: true, trim: true },
    accountName: { type: String, required: true, trim: true, maxlength: 150 },
    nameAr: { type: String, trim: true, maxlength: 150 },
    type: { type: String, enum: ['bank', 'cash_vault', 'investment', 'other'], required: true },
    bankName: { type: String, trim: true, maxlength: 100 },
    bankBranch: { type: String, trim: true, maxlength: 100 },
    iban: { type: String, trim: true, maxlength: 30 },
    currency: { type: String, enum: ['EGP', 'SAR', 'USD'], default: 'SAR' },
    balance: moneyField({ default: 0 }),
    glAccount: { type: Schema.Types.ObjectId, ref: 'Account', required: true },
    branch: { type: Schema.Types.ObjectId, ref: 'Branch' },
    isActive: { type: Boolean, default: true },
    isDefault: { type: Boolean, default: false },
    notes: { type: String, trim: true, maxlength: 500 },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

treasuryAccountSchema.index({ type: 1 });
treasuryAccountSchema.index({ glAccount: 1 });

export default mongoose.model<ITreasuryAccountDocument>('TreasuryAccount', treasuryAccountSchema);
