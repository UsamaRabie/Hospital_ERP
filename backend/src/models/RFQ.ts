import mongoose, { Schema, Document } from 'mongoose';
import { moneyField } from '../utils/money';

export const RFQ_STATUSES = ['draft', 'issued', 'quotation_received', 'comparison', 'awarded', 'cancelled'] as const;
export type RFQStatus = (typeof RFQ_STATUSES)[number];

export interface IRFQSupplierEntry {
  supplier: mongoose.Types.ObjectId;
  invitedAt: Date;
  respondedAt?: Date;
  status: 'invited' | 'responded' | 'declined';
}

export interface IRFQItem {
  inventoryItem: mongoose.Types.ObjectId;
  description?: string;
  quantity: number;
  unit: string;
  targetPrice?: number;
}

export interface IRFQDocument extends Document {
  rfqNumber: string;
  purchaseRequests: mongoose.Types.ObjectId[];
  branch?: mongoose.Types.ObjectId;
  department?: mongoose.Types.ObjectId;
  title: string;
  description?: string;
  issueDate: Date;
  responseDeadline: Date;
  status: RFQStatus;
  suppliers: IRFQSupplierEntry[];
  items: IRFQItem[];
  comparisonStatus: 'pending' | 'ready';
  selectedSupplier?: mongoose.Types.ObjectId;
  selectedQuotation?: mongoose.Types.ObjectId;
  awardReason?: string;
  awardedBy?: mongoose.Types.ObjectId;
  awardedAt?: Date;
  cancelledBy?: mongoose.Types.ObjectId;
  cancelledAt?: Date;
  cancellationReason?: string;
  createdBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const rfqSupplierSchema = new Schema<IRFQSupplierEntry>(
  {
    supplier: { type: Schema.Types.ObjectId, ref: 'Supplier', required: true },
    invitedAt: { type: Date, default: Date.now },
    respondedAt: { type: Date },
    status: {
      type: String,
      enum: ['invited', 'responded', 'declined'],
      default: 'invited',
    },
  },
  { _id: true }
);

const rfqItemSchema = new Schema<IRFQItem>(
  {
    inventoryItem: { type: Schema.Types.ObjectId, ref: 'InventoryItem', required: true },
    description: { type: String, trim: true, maxlength: 500 },
    quantity: {
      type: Number,
      required: true,
      min: [1, 'الكمية يجب أن تكون 1 على الأقل'],
    },
    unit: { type: String, required: true, trim: true, maxlength: 30 },
    targetPrice: moneyField({ min: 0 }),
  },
  { _id: true }
);

const rfqSchema = new Schema<IRFQDocument>(
  {
    rfqNumber: {
      type: String,
      required: [true, 'رقم طلب عرض الأسعار مطلوب'],
      unique: true,
      uppercase: true,
    },
    purchaseRequests: [{ type: Schema.Types.ObjectId, ref: 'PurchaseRequest' }],
    branch: { type: Schema.Types.ObjectId, ref: 'Branch' },
    department: { type: Schema.Types.ObjectId, ref: 'Department' },
    title: {
      type: String,
      required: [true, 'العنوان مطلوب'],
      trim: true,
      maxlength: [200, 'العنوان يجب ألا يتجاوز 200 حرف'],
    },
    description: {
      type: String,
      trim: true,
      maxlength: [1000, 'الوصف يجب ألا يتجاوز 1000 حرف'],
    },
    issueDate: { type: Date, default: Date.now },
    responseDeadline: { type: Date, required: [true, 'موعد الاستجابة مطلوب'] },
    status: {
      type: String,
      enum: { values: RFQ_STATUSES, message: 'حالة طلب عرض الأسعار غير صالحة' },
      default: 'draft',
      index: true,
    },
    suppliers: [rfqSupplierSchema],
    items: {
      type: [rfqItemSchema],
      validate: {
        validator: (v: any[]) => v.length > 0,
        message: 'يجب إضافة صنف واحد على الأقل',
      },
    },
    comparisonStatus: {
      type: String,
      enum: ['pending', 'ready'],
      default: 'pending',
    },
    selectedSupplier: { type: Schema.Types.ObjectId, ref: 'Supplier' },
    selectedQuotation: { type: Schema.Types.ObjectId, ref: 'SupplierQuotation' },
    awardReason: { type: String, trim: true, maxlength: 500 },
    awardedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    awardedAt: { type: Date },
    cancelledBy: { type: Schema.Types.ObjectId, ref: 'User' },
    cancelledAt: { type: Date },
    cancellationReason: { type: String, trim: true, maxlength: 500 },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);

rfqSchema.index({ status: 1, createdAt: -1 });
rfqSchema.index({ branch: 1, status: 1 });
rfqSchema.index({ responseDeadline: 1 });
rfqSchema.index({ selectedSupplier: 1 });

const RFQ =
  (mongoose.models.RFQ as mongoose.Model<IRFQDocument>) ||
  mongoose.model<IRFQDocument>('RFQ', rfqSchema);

export default RFQ;
