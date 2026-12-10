import mongoose, { Schema, Document } from 'mongoose';
import { moneyField } from '../utils/money';

export type CashierSessionStatus = 'open' | 'closed' | 'reconciled';

export interface ICashierSessionDocument extends Document {
  sessionNumber: string;
  drawer: mongoose.Types.ObjectId;
  cashier: mongoose.Types.ObjectId;
  branch?: mongoose.Types.ObjectId;
  status: CashierSessionStatus;
  openedAt: Date;
  closedAt?: Date;
  closingUser?: mongoose.Types.ObjectId;
  openingBalance: number;
  expectedClosingBalance?: number;
  actualClosingBalance?: number;
  difference?: number;
  closed?: boolean;
  reconciledAt?: Date;
  reconciledBy?: mongoose.Types.ObjectId;
  reconciliationNotes?: string;
  notes?: string;
  createdBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const cashierSessionSchema = new Schema<ICashierSessionDocument>(
  {
    sessionNumber: { type: String, required: true, unique: true, trim: true },
    drawer: { type: Schema.Types.ObjectId, ref: 'CashDrawer', required: true, index: true },
    cashier: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    branch: { type: Schema.Types.ObjectId, ref: 'Branch' },
    status: { type: String, enum: ['open', 'closed', 'reconciled'], default: 'open' },
    openedAt: { type: Date, default: Date.now },
    closedAt: { type: Date },
    closingUser: { type: Schema.Types.ObjectId, ref: 'User' },
    openingBalance: moneyField({ required: true, min: 0 }),
    expectedClosingBalance: moneyField({  }),
    actualClosingBalance: moneyField({  }),
    difference: { type: Number },
    closed: { type: Boolean, default: false },
    reconciledAt: { type: Date },
    reconciledBy: { type: Schema.Types.ObjectId, ref: 'User' },
    reconciliationNotes: { type: String, trim: true, maxlength: 500 },
    notes: { type: String, trim: true, maxlength: 500 },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

cashierSessionSchema.index({ drawer: 1, status: 1 });
cashierSessionSchema.index({ cashier: 1, status: 1 });

export default mongoose.model<ICashierSessionDocument>('CashierSession', cashierSessionSchema);
