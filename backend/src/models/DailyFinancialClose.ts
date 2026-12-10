import mongoose, { Schema, Document } from 'mongoose';
import { moneyField } from '../utils/money';

export type DailyCloseStatus = 'open' | 'closing' | 'closed' | 'reviewed';

export interface IDailyFinancialCloseDocument extends Document {
  closeDate: Date;
  branch?: mongoose.Types.ObjectId;
  status: DailyCloseStatus;
  totalRevenue: number;
  totalExpenses: number;
  totalCollections: number;
  totalDeposits: number;
  totalTransfers: number;
  pettyCashIn: number;
  pettyCashOut: number;
  cashVariance: number;
  expectedCash: number;
  actualCash: number;
  closedBy?: mongoose.Types.ObjectId;
  closedAt?: Date;
  reviewedBy?: mongoose.Types.ObjectId;
  reviewedAt?: Date;
  reviewNotes?: string;
  exceptions?: Array<{
    type: string;
    description: string;
    amount: number;
    severity: string;
  }>;
  notes?: string;
  createdBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const dailyFinancialCloseSchema = new Schema<IDailyFinancialCloseDocument>(
  {
    closeDate: { type: Date, required: true, index: true },
    branch: { type: Schema.Types.ObjectId, ref: 'Branch' },
    status: { type: String, enum: ['open', 'closing', 'closed', 'reviewed'], default: 'open', index: true },
    totalRevenue: moneyField({ default: 0 }),
    totalExpenses: moneyField({ default: 0 }),
    totalCollections: moneyField({ default: 0 }),
    totalDeposits: moneyField({ default: 0 }),
    totalTransfers: moneyField({ default: 0 }),
    pettyCashIn: moneyField({ default: 0 }),
    pettyCashOut: moneyField({ default: 0 }),
    cashVariance: moneyField({ default: 0 }),
    expectedCash: moneyField({ default: 0 }),
    actualCash: moneyField({ default: 0 }),
    closedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    closedAt: { type: Date },
    reviewedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    reviewedAt: { type: Date },
    reviewNotes: { type: String, trim: true, maxlength: 1000 },
    exceptions: [
      {
        type: { type: String, trim: true },
        description: { type: String, trim: true },
        amount: moneyField({  }),
        severity: { type: String, trim: true },
      },
    ],
    notes: { type: String, trim: true, maxlength: 1000 },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

dailyFinancialCloseSchema.index({ closeDate: 1, branch: 1 }, { unique: true, sparse: true });

export default mongoose.model<IDailyFinancialCloseDocument>('DailyFinancialClose', dailyFinancialCloseSchema);
