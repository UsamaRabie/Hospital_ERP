import mongoose, { Schema, Document } from 'mongoose';

export const PO_STATUSES = ['draft', 'pending_approval', 'approved', 'issued', 'sent', 'partially_received', 'fully_received', 'partially_invoiced', 'fully_invoiced', 'closed', 'cancelled'] as const;
export type POStatus = (typeof PO_STATUSES)[number];

export interface IPurchaseOrderLine {
  item: mongoose.Types.ObjectId;
  description?: string;
  skuSnapshot?: string;
  orderedQuantity: number;
  receivedQuantity: number;
  remainingQuantity: number;
  invoicedQuantity: number;
  remainingInvoiceQuantity: number;
  unitCost: number;
  taxPercent?: number;
  discountAmount?: number;
  lineTotal: number;
  expectedDeliveryDate?: Date;
}

export interface IOrderTotals {
  subtotal: number;
  taxTotal: number;
  discount: number;
  shipping: number;
  total: number;
}

export interface IPurchaseOrderDocument extends Document {
  poNumber: string;
  supplier: mongoose.Types.ObjectId;
  warehouse: mongoose.Types.ObjectId;
  rfq?: mongoose.Types.ObjectId;
  quotation?: mongoose.Types.ObjectId;
  purchaseRequests: mongoose.Types.ObjectId[];
  request?: mongoose.Types.ObjectId;
  branch?: mongoose.Types.ObjectId;
  department?: mongoose.Types.ObjectId;
  orderDate: Date;
  expectedDeliveryDate?: Date;
  currency: string;
  items: IPurchaseOrderLine[];
  totals: IOrderTotals;
  status: POStatus;
  approvalStatus: 'pending' | 'approved' | 'rejected';
  approvedBy?: mongoose.Types.ObjectId;
  approvedAt?: Date;
  sentAt?: Date;
  sentBy?: mongoose.Types.ObjectId;
  issuedAt?: Date;
  cancelledBy?: mongoose.Types.ObjectId;
  cancelledAt?: Date;
  cancellationReason?: string;
  receivedAmount: number;
  invoicedAmount: number;
  outstandingAmount: number;
  notes?: string;
  attachments: string[];
  createdBy: mongoose.Types.ObjectId;
  closedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const poLineSchema = new Schema<IPurchaseOrderLine>(
  {
    item: { type: Schema.Types.ObjectId, ref: 'InventoryItem', required: true },
    description: { type: String, trim: true, maxlength: 500 },
    skuSnapshot: { type: String, trim: true, maxlength: 60 },
    orderedQuantity: {
      type: Number,
      required: true,
      min: [1, 'الكمية يجب أن تكون 1 على الأقل'],
    },
    receivedQuantity: {
      type: Number,
      default: 0,
      min: [0, 'الكمية المستلمة لا يمكن أن تكون سالبة'],
    },
    remainingQuantity: {
      type: Number,
      default: 0,
      min: 0,
    },
    invoicedQuantity: {
      type: Number,
      default: 0,
      min: 0,
    },
    remainingInvoiceQuantity: {
      type: Number,
      default: 0,
      min: 0,
    },
    unitCost: {
      type: Number,
      required: true,
      min: [0, 'تكلفة الوحدة لا يمكن أن تكون سالبة'],
    },
    taxPercent: {
      type: Number,
      default: 0,
      min: [0, 'نسبة الضريبة لا يمكن أن تكون سالبة'],
      max: [100, 'نسبة الضريبة لا يمكن أن تتجاوز 100'],
    },
    discountAmount: {
      type: Number,
      default: 0,
      min: [0, 'مبلغ الخصم لا يمكن أن يكون سالبًا'],
    },
    lineTotal: {
      type: Number,
      required: true,
      min: [0, 'الإجمالي الفرعي لا يمكن أن يكون سالبًا'],
    },
    expectedDeliveryDate: { type: Date },
  },
  { _id: true }
);

const orderTotalsSchema = new Schema<IOrderTotals>(
  {
    subtotal: { type: Number, default: 0 },
    taxTotal: { type: Number, default: 0 },
    discount: { type: Number, default: 0 },
    shipping: { type: Number, default: 0 },
    total: { type: Number, default: 0 },
  },
  { _id: false }
);

const purchaseOrderSchema = new Schema<IPurchaseOrderDocument>(
  {
    poNumber: {
      type: String,
      required: [true, 'رقم أمر الشراء مطلوب'],
      unique: true,
      uppercase: true,
    },
    supplier: { type: Schema.Types.ObjectId, ref: 'Supplier', required: true, index: true },
    warehouse: { type: Schema.Types.ObjectId, ref: 'Warehouse', required: true },
    rfq: { type: Schema.Types.ObjectId, ref: 'RFQ' },
    quotation: { type: Schema.Types.ObjectId, ref: 'SupplierQuotation' },
    purchaseRequests: [{ type: Schema.Types.ObjectId, ref: 'PurchaseRequest' }],
    request: { type: Schema.Types.ObjectId, ref: 'PurchaseRequest' },
    branch: { type: Schema.Types.ObjectId, ref: 'Branch' },
    department: { type: Schema.Types.ObjectId, ref: 'Department' },
    orderDate: { type: Date, default: Date.now },
    expectedDeliveryDate: { type: Date },
    currency: {
      type: String,
      default: 'SAR',
      maxlength: [3, 'رمز العملة يجب ألا يتجاوز 3 أحرف'],
    },
    items: {
      type: [poLineSchema],
      validate: {
        validator: (v: any[]) => v.length > 0,
        message: 'يجب إضافة صنف واحد على الأقل',
      },
    },
    totals: { type: orderTotalsSchema, default: () => ({}) },
    status: {
      type: String,
      enum: { values: PO_STATUSES, message: 'حالة أمر الشراء غير صالحة' },
      default: 'draft',
      index: true,
    },
    approvalStatus: {
      type: String,
      enum: ['pending', 'approved', 'rejected'],
      default: 'pending',
    },
    approvedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    approvedAt: { type: Date },
    sentAt: { type: Date },
    sentBy: { type: Schema.Types.ObjectId, ref: 'User' },
    issuedAt: { type: Date },
    cancelledBy: { type: Schema.Types.ObjectId, ref: 'User' },
    cancelledAt: { type: Date },
    cancellationReason: { type: String, trim: true, maxlength: 500 },
    receivedAmount: { type: Number, default: 0, min: 0 },
    invoicedAmount: { type: Number, default: 0, min: 0 },
    outstandingAmount: { type: Number, default: 0, min: 0 },
    notes: {
      type: String,
      trim: true,
      maxlength: [1000, 'الملاحظات يجب ألا تتجاوز 1000 حرف'],
    },
    attachments: [{ type: String, maxlength: 500 }],
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    closedAt: { type: Date },
  },
  { timestamps: true }
);

purchaseOrderSchema.index({ status: 1, createdAt: -1 });
purchaseOrderSchema.index({ branch: 1, status: 1 });
purchaseOrderSchema.index({ department: 1, status: 1 });
purchaseOrderSchema.index({ expectedDeliveryDate: 1 });
purchaseOrderSchema.index({ rfq: 1 });

const PurchaseOrder =
  (mongoose.models.PurchaseOrder as mongoose.Model<IPurchaseOrderDocument>) ||
  mongoose.model<IPurchaseOrderDocument>('PurchaseOrder', purchaseOrderSchema);

export default PurchaseOrder;
