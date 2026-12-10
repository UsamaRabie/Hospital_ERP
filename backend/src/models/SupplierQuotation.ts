import mongoose, { Schema, Document } from 'mongoose';
import { moneyField } from '../utils/money';

export const QUOTATION_STATUSES = ['draft', 'submitted', 'selected', 'rejected', 'expired'] as const;
export type QuotationStatus = (typeof QUOTATION_STATUSES)[number];

export interface IQuotationItem {
  inventoryItem: mongoose.Types.ObjectId;
  description?: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  discount?: number;
  taxRate?: number;
  taxAmount?: number;
  lineTotal: number;
  availableQuantity?: number;
  leadTimeDays?: number;
}

export interface ISupplierQuotationDocument extends Document {
  quotationNumber: string;
  rfq: mongoose.Types.ObjectId;
  supplier: mongoose.Types.ObjectId;
  quotationDate: Date;
  validUntil: Date;
  currency: string;
  subtotal: number;
  discount: number;
  taxAmount: number;
  shippingAmount: number;
  totalAmount: number;
  paymentTerms?: string;
  deliveryTerms?: string;
  leadTimeDays?: number;
  warrantyTerms?: string;
  status: QuotationStatus;
  notes?: string;
  attachments: string[];
  items: IQuotationItem[];
  submittedBy?: mongoose.Types.ObjectId;
  selectedBy?: mongoose.Types.ObjectId;
  selectedAt?: Date;
  rejectionReason?: string;
  createdBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const quotationItemSchema = new Schema<IQuotationItem>(
  {
    inventoryItem: { type: Schema.Types.ObjectId, ref: 'InventoryItem', required: true },
    description: { type: String, trim: true, maxlength: 500 },
    quantity: {
      type: Number,
      required: true,
      min: [1, 'الكمية يجب أن تكون 1 على الأقل'],
    },
    unit: { type: String, required: true, trim: true, maxlength: 30 },
    unitPrice: moneyField({ required: true, min: 0, minMessage: 'سعر الوحدة لا يمكن أن يكون سالبًا' }),
    discount: moneyField({ default: 0, min: 0 }),
    taxRate: { type: Number, default: 0, min: 0, max: 100 },
    taxAmount: moneyField({ default: 0, min: 0 }),
    lineTotal: moneyField({ required: true, min: 0, minMessage: 'الإجمالي لا يمكن أن يكون سالبًا' }),
    availableQuantity: { type: Number, min: 0 },
    leadTimeDays: { type: Number, min: 0 },
  },
  { _id: true }
);

const supplierQuotationSchema = new Schema<ISupplierQuotationDocument>(
  {
    quotationNumber: {
      type: String,
      required: [true, 'رقم عرض الأسعار مطلوب'],
      unique: true,
      uppercase: true,
    },
    rfq: { type: Schema.Types.ObjectId, ref: 'RFQ', required: true, index: true },
    supplier: { type: Schema.Types.ObjectId, ref: 'Supplier', required: true, index: true },
    quotationDate: { type: Date, default: Date.now },
    validUntil: { type: Date, required: [true, 'تاريخ انتهاء الصلاحية مطلوب'] },
    currency: { type: String, default: 'SAR', maxlength: 3 },
    subtotal: moneyField({ default: 0, min: 0 }),
    discount: moneyField({ default: 0, min: 0 }),
    taxAmount: moneyField({ default: 0, min: 0 }),
    shippingAmount: moneyField({ default: 0, min: 0 }),
    totalAmount: moneyField({ default: 0, min: 0 }),
    paymentTerms: { type: String, trim: true, maxlength: 200 },
    deliveryTerms: { type: String, trim: true, maxlength: 200 },
    leadTimeDays: { type: Number, min: 0 },
    warrantyTerms: { type: String, trim: true, maxlength: 500 },
    status: {
      type: String,
      enum: { values: QUOTATION_STATUSES, message: 'حالة عرض الأسعار غير صالحة' },
      default: 'draft',
      index: true,
    },
    notes: { type: String, trim: true, maxlength: 1000 },
    attachments: [{ type: String, maxlength: 500 }],
    items: {
      type: [quotationItemSchema],
      validate: {
        validator: (v: any[]) => v.length > 0,
        message: 'يجب إضافة صنف واحد على الأقل',
      },
    },
    submittedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    selectedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    selectedAt: { type: Date },
    rejectionReason: { type: String, trim: true, maxlength: 500 },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);

supplierQuotationSchema.index({ rfq: 1, supplier: 1 });
supplierQuotationSchema.index({ supplier: 1, quotationDate: -1 });
supplierQuotationSchema.index({ validUntil: 1 });

const SupplierQuotation =
  (mongoose.models.SupplierQuotation as mongoose.Model<ISupplierQuotationDocument>) ||
  mongoose.model<ISupplierQuotationDocument>('SupplierQuotation', supplierQuotationSchema);

export default SupplierQuotation;
