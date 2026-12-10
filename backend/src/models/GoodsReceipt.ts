import mongoose, { Schema, Document } from 'mongoose';
import { moneyField } from '../utils/money';

export const GR_STATUSES = ['draft', 'posted', 'cancelled'] as const;
export type GRStatus = (typeof GR_STATUSES)[number];

export interface IGoodsReceiptLine {
  item: mongoose.Types.ObjectId;
  quantityReceived: number;
  quantityRejected: number;
  rejectionReason?: string;
  batchNumber: string;
  expiryDate?: Date;
  unitCost: number;
}

export interface IGoodsReceiptDocument extends Document {
  receiptNumber: string;
  receiptDate?: Date;
  purchaseOrder: mongoose.Types.ObjectId;
  warehouse: mongoose.Types.ObjectId;
  supplier?: mongoose.Types.ObjectId;
  status: GRStatus;
  lines: IGoodsReceiptLine[];
  postedAt?: Date;
  postedBy?: mongoose.Types.ObjectId;
  cancelledAt?: Date;
  cancelledBy?: mongoose.Types.ObjectId;
  cancelReason?: string;
  idempotencyKey?: string;
  createdAt: Date;
  updatedAt: Date;
}

const grLineSchema = new Schema<IGoodsReceiptLine>(
  {
    item: { type: Schema.Types.ObjectId, ref: 'InventoryItem', required: true },
    quantityReceived: {
      type: Number,
      required: true,
      min: [0, 'الكمية المستلمة لا يمكن أن تكون سالبة'],
    },
    quantityRejected: {
      type: Number,
      default: 0,
      min: [0, 'الكمية المرفوضة لا يمكن أن تكون سالبة'],
    },
    rejectionReason: {
      type: String,
      trim: true,
      maxlength: [500, 'سبب الرفض يجب ألا يتجاوز 500 حرف'],
    },
    batchNumber: {
      type: String,
      required: true,
      trim: true,
      maxlength: [60, 'رقم الدفعة يجب ألا يتجاوز 60 حرفًا'],
      default: 'STD',
    },
    expiryDate: { type: Date },
    unitCost: moneyField({ required: true, min: 0, minMessage: 'تكلفة الوحدة لا يمكن أن تكون سالبة' }),
  },
  { _id: true }
);

const goodsReceiptSchema = new Schema<IGoodsReceiptDocument>(
  {
    receiptNumber: {
      type: String,
      required: [true, 'رقم استلام البضاعة مطلوب'],
      unique: true,
      uppercase: true,
    },
    purchaseOrder: { type: Schema.Types.ObjectId, ref: 'PurchaseOrder', required: true, index: true },
    warehouse: { type: Schema.Types.ObjectId, ref: 'Warehouse', required: true },
    supplier: { type: Schema.Types.ObjectId, ref: 'Supplier' },
    status: {
      type: String,
      enum: { values: GR_STATUSES, message: 'حالة استلام البضاعة غير صالحة' },
      default: 'draft',
      index: true,
    },
    lines: {
      type: [grLineSchema],
      validate: {
        validator: (v: any[]) => v.length > 0,
        message: 'يجب إضافة صنف واحد على الأقل',
      },
    },
    /* The receipt had no date of its own (timestamps are off for this
       collection), so the list showed "Invalid Date" for every row. */
    receiptDate: { type: Date, default: Date.now, index: true },
    postedAt: { type: Date },
    postedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    cancelledAt: { type: Date },
    cancelledBy: { type: Schema.Types.ObjectId, ref: 'User' },
    cancelReason: {
      type: String,
      trim: true,
      maxlength: [500, 'سبب الإلغاء يجب ألا يتجاوز 500 حرف'],
    },
    idempotencyKey: {
      type: String,
      trim: true,
      maxlength: [100, 'المفتاح المميز يجب ألا يتجاوز 100 حرف'],
    },
  },
  { timestamps: false }
);

goodsReceiptSchema.index({ idempotencyKey: 1 }, { unique: true, sparse: true });
goodsReceiptSchema.index({ status: 1, createdAt: -1 });

const GoodsReceipt =
  (mongoose.models.GoodsReceipt as mongoose.Model<IGoodsReceiptDocument>) ||
  mongoose.model<IGoodsReceiptDocument>('GoodsReceipt', goodsReceiptSchema);

export default GoodsReceipt;
