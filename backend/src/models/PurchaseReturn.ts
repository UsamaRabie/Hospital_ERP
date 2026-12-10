import mongoose, { Schema, Document } from 'mongoose';
import { moneyField } from '../utils/money';

export const RETURN_STATUSES = ['draft', 'submitted', 'approved', 'processed', 'cancelled'] as const;
export type ReturnStatus = (typeof RETURN_STATUSES)[number];

export interface IPurchaseReturnItem {
  inventoryItem: mongoose.Types.ObjectId;
  stockBatch?: mongoose.Types.ObjectId;
  quantity: number;
  unitPrice: number;
  taxRate?: number;
  taxAmount?: number;
  total: number;
}

export interface IPurchaseReturnDocument extends Document {
  returnNumber: string;
  purchaseOrder: mongoose.Types.ObjectId;
  supplier: mongoose.Types.ObjectId;
  goodsReceipt?: mongoose.Types.ObjectId;
  branch?: mongoose.Types.ObjectId;
  department?: mongoose.Types.ObjectId;
  returnDate: Date;
  reason: string;
  status: ReturnStatus;
  currency: string;
  subtotal: number;
  taxAmount: number;
  totalAmount: number;
  approvedBy?: mongoose.Types.ObjectId;
  approvedAt?: Date;
  processedBy?: mongoose.Types.ObjectId;
  processedAt?: Date;
  cancellationReason?: string;
  items: IPurchaseReturnItem[];
  notes?: string;
  createdBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const returnItemSchema = new Schema<IPurchaseReturnItem>(
  {
    inventoryItem: { type: Schema.Types.ObjectId, ref: 'InventoryItem', required: true },
    stockBatch: { type: Schema.Types.ObjectId, ref: 'StockBatch' },
    quantity: {
      type: Number,
      required: true,
      min: [1, 'الكمية يجب أن تكون 1 على الأقل'],
    },
    unitPrice: moneyField({ required: true, min: 0, minMessage: 'سعر الوحدة لا يمكن أن يكون سالبًا' }),
    taxRate: { type: Number, default: 0, min: 0, max: 100 },
    taxAmount: moneyField({ default: 0, min: 0 }),
    total: moneyField({ required: true, min: 0, minMessage: 'الإجمالي لا يمكن أن يكون سالبًا' }),
  },
  { _id: true }
);

const purchaseReturnSchema = new Schema<IPurchaseReturnDocument>(
  {
    returnNumber: {
      type: String,
      required: [true, 'رقم المرتجع مطلوب'],
      unique: true,
      uppercase: true,
    },
    purchaseOrder: { type: Schema.Types.ObjectId, ref: 'PurchaseOrder', required: true, index: true },
    supplier: { type: Schema.Types.ObjectId, ref: 'Supplier', required: true, index: true },
    goodsReceipt: { type: Schema.Types.ObjectId, ref: 'GoodsReceipt' },
    branch: { type: Schema.Types.ObjectId, ref: 'Branch' },
    department: { type: Schema.Types.ObjectId, ref: 'Department' },
    returnDate: { type: Date, default: Date.now },
    reason: {
      type: String,
      required: [true, 'سبب المرتجع مطلوب'],
      trim: true,
      maxlength: [500, 'سبب المرتجع يجب ألا يتجاوز 500 حرف'],
    },
    status: {
      type: String,
      enum: { values: RETURN_STATUSES, message: 'حالة المرتجع غير صالحة' },
      default: 'draft',
      index: true,
    },
    currency: { type: String, default: 'SAR', maxlength: 3 },
    subtotal: moneyField({ default: 0, min: 0 }),
    taxAmount: moneyField({ default: 0, min: 0 }),
    totalAmount: moneyField({ default: 0, min: 0 }),
    approvedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    approvedAt: { type: Date },
    processedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    processedAt: { type: Date },
    cancellationReason: { type: String, trim: true, maxlength: 500 },
    items: {
      type: [returnItemSchema],
      validate: {
        validator: (v: any[]) => v.length > 0,
        message: 'يجب إضافة صنف واحد على الأقل',
      },
    },
    notes: { type: String, trim: true, maxlength: 1000 },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);

purchaseReturnSchema.index({ status: 1, createdAt: -1 });
purchaseReturnSchema.index({ branch: 1, status: 1 });

const PurchaseReturn =
  (mongoose.models.PurchaseReturn as mongoose.Model<IPurchaseReturnDocument>) ||
  mongoose.model<IPurchaseReturnDocument>('PurchaseReturn', purchaseReturnSchema);

export default PurchaseReturn;
