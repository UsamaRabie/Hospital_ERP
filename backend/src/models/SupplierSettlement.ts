import mongoose, { Schema, Document } from 'mongoose';
import { moneyField } from '../utils/money';

export type SupplierSettlementStatus = 'draft' | 'pending_approval' | 'approved' | 'paid' | 'cancelled' | 'reversed';

export interface ISupplierSettlementDocument extends Document {
  settlementNumber: string;
  supplier: mongoose.Types.ObjectId;
  amount: number;
  currency: string;
  paymentMethod: 'cash' | 'card' | 'bank_transfer' | 'other';
  paymentDate: Date;
  referenceNumber?: string;
  invoiceRefs?: string[];
  goodsReceipts?: mongoose.Types.ObjectId[];
  status: SupplierSettlementStatus;
  requestedBy: mongoose.Types.ObjectId;
  approvedBy?: mongoose.Types.ObjectId;
  approvedAt?: Date;
  cancelledBy?: mongoose.Types.ObjectId;
  cancelledAt?: Date;
  cancellationReason?: string;
  reversedBy?: mongoose.Types.ObjectId;
  reversedAt?: Date;
  reversalReason?: string;
  treasuryAccount?: mongoose.Types.ObjectId;
  postedToGl?: boolean;
  journalEntry?: mongoose.Types.ObjectId;
  financialTransaction?: mongoose.Types.ObjectId;
  notes?: string;
  createdBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const supplierSettlementSchema = new Schema<ISupplierSettlementDocument>(
  {
    settlementNumber: { type: String, required: true, unique: true },
    supplier: { type: Schema.Types.ObjectId, ref: 'Supplier', required: true, index: true },
    amount: moneyField({ required: true, min: 0.01 }),
    currency: { type: String, enum: ['EGP', 'SAR', 'USD'], default: 'SAR' },
    paymentMethod: { type: String, enum: ['cash', 'card', 'bank_transfer', 'other'], required: true },
    paymentDate: { type: Date, default: Date.now },
    referenceNumber: { type: String, trim: true, maxlength: 100 },
    invoiceRefs: [{ type: String, trim: true }],
    goodsReceipts: [{ type: Schema.Types.ObjectId, ref: 'GoodsReceipt' }],
    status: {
      type: String,
      enum: ['draft', 'pending_approval', 'approved', 'paid', 'cancelled', 'reversed'],
      default: 'draft',
      index: true,
    },
    requestedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    approvedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    approvedAt: { type: Date },
    cancelledBy: { type: Schema.Types.ObjectId, ref: 'User' },
    cancelledAt: { type: Date },
    cancellationReason: { type: String, trim: true, maxlength: 500 },
    reversedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    reversedAt: { type: Date },
    reversalReason: { type: String, trim: true, maxlength: 500 },
    treasuryAccount: { type: Schema.Types.ObjectId, ref: 'TreasuryAccount' },
    postedToGl: { type: Boolean, default: false },
    journalEntry: { type: Schema.Types.ObjectId, ref: 'JournalEntry' },
    financialTransaction: { type: Schema.Types.ObjectId, ref: 'FinancialTransaction' },
    notes: { type: String, trim: true, maxlength: 500 },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

supplierSettlementSchema.index({ status: 1, paymentDate: -1 });
supplierSettlementSchema.index({ supplier: 1, paymentDate: -1 });

export default mongoose.model<ISupplierSettlementDocument>('SupplierSettlement', supplierSettlementSchema);
