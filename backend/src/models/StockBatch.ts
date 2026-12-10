import mongoose, { Schema, Document } from 'mongoose';
import { moneyField } from '../utils/money';

export const BATCH_STATUSES = ['active', 'expired', 'depleted', 'quarantined'] as const;
export type BatchStatus = (typeof BATCH_STATUSES)[number];

export interface IStockBatchDocument extends Document {
  item: mongoose.Types.ObjectId;
  warehouse: mongoose.Types.ObjectId;
  batchNumber: string;
  expiryDate?: Date;
  receivedQuantity: number;
  availableQuantity: number;
  unitCost: number;
  status: BatchStatus;
  receivedAt: Date;
  sourceReceipt?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const stockBatchSchema = new Schema<IStockBatchDocument>(
  {
    item: { type: Schema.Types.ObjectId, ref: 'InventoryItem', required: true },
    warehouse: { type: Schema.Types.ObjectId, ref: 'Warehouse', required: true },
    batchNumber: {
      type: String,
      required: true,
      trim: true,
      maxlength: [60, 'رقم الدفعة يجب ألا يتجاوز 60 حرفًا'],
      default: 'STD',
    },
    expiryDate: { type: Date },
    receivedQuantity: {
      type: Number,
      required: true,
      min: [0, 'الكمية المستلمة لا يمكن أن تكون سالبة'],
    },
    availableQuantity: {
      type: Number,
      required: true,
      min: [0, 'الكمية المتاحة لا يمكن أن تكون سالبة'],
    },
    unitCost: moneyField({ required: true, min: 0, minMessage: 'تكلفة الوحدة لا يمكن أن تكون سالبة' }),
    status: {
      type: String,
      enum: { values: BATCH_STATUSES, message: 'حالة دفعة غير صالحة' },
      default: 'active',
      index: true,
    },
    receivedAt: { type: Date, default: Date.now },
    sourceReceipt: { type: Schema.Types.ObjectId, ref: 'GoodsReceipt' },
  },
  { timestamps: true }
);

stockBatchSchema.index({ warehouse: 1, item: 1, batchNumber: 1 }, { unique: true });
stockBatchSchema.index({ item: 1, warehouse: 1, status: 1, expiryDate: 1 });
stockBatchSchema.index({ status: 1, expiryDate: 1 });

const StockBatch =
  (mongoose.models.StockBatch as mongoose.Model<IStockBatchDocument>) ||
  mongoose.model<IStockBatchDocument>('StockBatch', stockBatchSchema);

export default StockBatch;
