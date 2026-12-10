import mongoose, { Schema, Document } from 'mongoose';
import { moneyField } from '../utils/money';

export const SUPPLIER_INVOICE_STATUSES = ['draft', 'matched', 'partially_matched', 'mismatch', 'approved', 'posted', 'cancelled'] as const;
export type SupplierInvoiceStatus = (typeof SUPPLIER_INVOICE_STATUSES)[number];

export const PAYMENT_STATUSES = ['unpaid', 'partially_paid', 'paid'] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export interface ISupplierInvoiceDocument extends Document {
  invoiceNumber: string;
  supplier: mongoose.Types.ObjectId;
  purchaseOrder?: mongoose.Types.ObjectId;
  goodsReceipts: mongoose.Types.ObjectId[];
  invoiceDate: Date;
  dueDate?: Date;
  currency: string;
  subtotal: number;
  discount: number;
  taxAmount: number;
  totalAmount: number;
  status: SupplierInvoiceStatus;
  matchingStatus: 'pending' | 'matched' | 'partially_matched' | 'mismatch';
  approvedBy?: mongoose.Types.ObjectId;
  approvedAt?: Date;
  postedAt?: Date;
  postedBy?: mongoose.Types.ObjectId;
  cancellationReason?: string;
  paymentStatus: PaymentStatus;
  paidAmount: number;
  outstandingAmount: number;
  invoiceReference?: string;
  attachments: string[];
  notes?: string;
  createdBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const supplierInvoiceSchema = new Schema<ISupplierInvoiceDocument>(
  {
    invoiceNumber: {
      type: String,
      required: [true, 'رقم فاتورة المورد مطلوب'],
      uppercase: true,
    },
    supplier: { type: Schema.Types.ObjectId, ref: 'Supplier', required: true, index: true },
    purchaseOrder: { type: Schema.Types.ObjectId, ref: 'PurchaseOrder', index: true },
    goodsReceipts: [{ type: Schema.Types.ObjectId, ref: 'GoodsReceipt' }],
    invoiceDate: { type: Date, default: Date.now },
    dueDate: { type: Date },
    currency: { type: String, default: 'SAR', maxlength: 3 },
    subtotal: moneyField({ default: 0, min: 0 }),
    discount: moneyField({ default: 0, min: 0 }),
    taxAmount: moneyField({ default: 0, min: 0 }),
    totalAmount: moneyField({ required: true, requiredMessage: 'الإجمالي مطلوب', min: 0, minMessage: 'الإجمالي لا يمكن أن يكون سالبًا' }),
    status: {
      type: String,
      enum: { values: SUPPLIER_INVOICE_STATUSES, message: 'حالة فاتورة المورد غير صالحة' },
      default: 'draft',
      index: true,
    },
    matchingStatus: {
      type: String,
      enum: ['pending', 'matched', 'partially_matched', 'mismatch'],
      default: 'pending',
      index: true,
    },
    approvedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    approvedAt: { type: Date },
    postedAt: { type: Date },
    postedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    cancellationReason: { type: String, trim: true, maxlength: 500 },
    paymentStatus: {
      type: String,
      enum: PAYMENT_STATUSES,
      default: 'unpaid',
    },
    paidAmount: moneyField({ default: 0, min: 0 }),
    outstandingAmount: moneyField({ default: 0, min: 0 }),
    invoiceReference: { type: String, trim: true, maxlength: 100 },
    attachments: [{ type: String, maxlength: 500 }],
    notes: { type: String, trim: true, maxlength: 1000 },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);

supplierInvoiceSchema.index({ invoiceNumber: 1, supplier: 1 });
supplierInvoiceSchema.index({ status: 1, createdAt: -1 });
supplierInvoiceSchema.index({ dueDate: 1 });

const SupplierInvoice =
  (mongoose.models.SupplierInvoice as mongoose.Model<ISupplierInvoiceDocument>) ||
  mongoose.model<ISupplierInvoiceDocument>('SupplierInvoice', supplierInvoiceSchema);

export default SupplierInvoice;
