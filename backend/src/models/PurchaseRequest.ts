import mongoose, { Schema, Document } from 'mongoose';
import { moneyField } from '../utils/money';

export const PR_STATUSES = ['draft', 'submitted', 'approved', 'rejected', 'cancelled', 'converted'] as const;
export type PRStatus = (typeof PR_STATUSES)[number];

export interface IPurchaseRequestItem {
  inventoryItem: mongoose.Types.ObjectId;
  itemNameSnapshot?: string;
  skuSnapshot?: string;
  description?: string;
  requestedQuantity: number;
  unit?: string;
  estimatedUnitPrice?: number;
  estimatedTotal?: number;
  preferredSupplier?: mongoose.Types.ObjectId;
  justification?: string;
  notes?: string;
}

export interface IPurchaseRequestDocument extends Document {
  requestNumber: string;
  title?: string;
  description?: string;
  requestedBy: mongoose.Types.ObjectId;
  branch?: mongoose.Types.ObjectId;
  department?: mongoose.Types.ObjectId;
  warehouse: mongoose.Types.ObjectId;
  requestedDate?: Date;
  requiredDate?: Date;
  priority: 'low' | 'medium' | 'high' | 'urgent';
  justification?: string;
  items: IPurchaseRequestItem[];
  reason?: string;
  currency?: string;
  estimatedTotal?: number;
  approvedAmount?: number;
  status: PRStatus;
  attachments: string[];
  rejectionReason?: string;
  submittedAt?: Date;
  approvedBy?: mongoose.Types.ObjectId;
  approvedAt?: Date;
  rejectedAt?: Date;
  rejectedBy?: mongoose.Types.ObjectId;
  convertedToRfq?: boolean;
  rfq?: mongoose.Types.ObjectId;
  convertedAt?: Date;
  convertedBy?: mongoose.Types.ObjectId;
  notes?: string;
  createdBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const prItemSchema = new Schema<IPurchaseRequestItem>(
  {
    inventoryItem: { type: Schema.Types.ObjectId, ref: 'InventoryItem', required: true },
    itemNameSnapshot: { type: String, trim: true, maxlength: 200 },
    skuSnapshot: { type: String, trim: true, maxlength: 60 },
    description: { type: String, trim: true, maxlength: 500 },
    requestedQuantity: {
      type: Number,
      required: true,
      min: [1, 'الكمية المطلوبة يجب أن تكون 1 على الأقل'],
    },
    unit: { type: String, trim: true, maxlength: 30 },
    estimatedUnitPrice: moneyField({ min: 0 }),
    estimatedTotal: moneyField({ min: 0 }),
    preferredSupplier: { type: Schema.Types.ObjectId, ref: 'Supplier' },
    justification: { type: String, trim: true, maxlength: 300 },
    notes: {
      type: String,
      trim: true,
      maxlength: [300, 'ملاحظات الصنف يجب ألا تتجاوز 300 حرف'],
    },
  },
  { _id: true }
);

const purchaseRequestSchema = new Schema<IPurchaseRequestDocument>(
  {
    requestNumber: {
      type: String,
      required: [true, 'رقم طلب الشراء مطلوب'],
      unique: true,
      uppercase: true,
    },
    title: { type: String, trim: true, maxlength: 200 },
    description: { type: String, trim: true, maxlength: 1000 },
    requestedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    branch: { type: Schema.Types.ObjectId, ref: 'Branch' },
    department: { type: Schema.Types.ObjectId, ref: 'Department' },
    warehouse: { type: Schema.Types.ObjectId, ref: 'Warehouse', required: true },
    requestedDate: { type: Date, default: Date.now },
    requiredDate: { type: Date },
    priority: {
      type: String,
      enum: ['low', 'medium', 'high', 'urgent'],
      default: 'medium',
    },
    justification: { type: String, trim: true, maxlength: 1000 },
    items: {
      type: [prItemSchema],
      validate: {
        validator: (v: any[]) => v.length > 0,
        message: 'يجب إضافة صنف واحد على الأقل',
      },
    },
    reason: {
      type: String,
      trim: true,
      maxlength: [500, 'السبب يجب ألا يتجاوز 500 حرف'],
    },
    currency: { type: String, default: 'SAR', maxlength: 3 },
    estimatedTotal: moneyField({ default: 0, min: 0 }),
    approvedAmount: moneyField({ min: 0 }),
    status: {
      type: String,
      enum: { values: PR_STATUSES, message: 'حالة طلب الشراء غير صالحة' },
      default: 'draft',
      index: true,
    },
    attachments: [{ type: String, maxlength: 500 }],
    rejectionReason: {
      type: String,
      trim: true,
      maxlength: [500, 'سبب الرفض يجب ألا يتجاوز 500 حرف'],
    },
    submittedAt: { type: Date },
    approvedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    approvedAt: { type: Date },
    rejectedAt: { type: Date },
    rejectedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    convertedToRfq: { type: Boolean, default: false },
    rfq: { type: Schema.Types.ObjectId, ref: 'RFQ' },
    convertedAt: { type: Date },
    convertedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    notes: { type: String, trim: true, maxlength: 1000 },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

purchaseRequestSchema.index({ requestedBy: 1, createdAt: -1 });
purchaseRequestSchema.index({ status: 1, createdAt: -1 });
purchaseRequestSchema.index({ branch: 1, status: 1 });
purchaseRequestSchema.index({ department: 1, status: 1 });
purchaseRequestSchema.index({ requiredDate: 1 });
purchaseRequestSchema.index({ priority: 1, status: 1 });

const PurchaseRequest =
  (mongoose.models.PurchaseRequest as mongoose.Model<IPurchaseRequestDocument>) ||
  mongoose.model<IPurchaseRequestDocument>('PurchaseRequest', purchaseRequestSchema);

export default PurchaseRequest;
