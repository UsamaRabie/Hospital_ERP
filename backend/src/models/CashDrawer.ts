import mongoose, { Schema, Document } from 'mongoose';
import { moneyField } from '../utils/money';

export type CashDrawerStatus = 'active' | 'inactive';

export interface ICashDrawerDocument extends Document {
  drawerNumber: string;
  drawerName: string;
  nameAr?: string;
  location?: string;
  branch?: mongoose.Types.ObjectId;
  defaultCurrency: string;
  maxBalance?: number;
  status: CashDrawerStatus;
  currentSession?: mongoose.Types.ObjectId;
  createdBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const cashDrawerSchema = new Schema<ICashDrawerDocument>(
  {
    drawerNumber: { type: String, required: true, unique: true, trim: true },
    drawerName: { type: String, required: true, trim: true, maxlength: 100 },
    nameAr: { type: String, trim: true, maxlength: 100 },
    location: { type: String, trim: true, maxlength: 200 },
    branch: { type: Schema.Types.ObjectId, ref: 'Branch' },
    defaultCurrency: { type: String, enum: ['EGP', 'SAR', 'USD'], default: 'SAR' },
    maxBalance: moneyField({ min: 0 }),
    status: { type: String, enum: ['active', 'inactive'], default: 'active' },
    currentSession: { type: Schema.Types.ObjectId, ref: 'CashierSession' },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

cashDrawerSchema.index({ branch: 1 });
cashDrawerSchema.index({ status: 1 });

export default mongoose.model<ICashDrawerDocument>('CashDrawer', cashDrawerSchema);
