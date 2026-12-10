import mongoose, { Schema, Document } from 'mongoose';
import { moneyField } from '../utils/money';

export const ITEM_CATEGORIES = [
  'medication',
  'medical_supply',
  'lab_consumable',
  'radiology_consumable',
  'general_supply',
  'equipment',
] as const;

export type ItemCategory = (typeof ITEM_CATEGORIES)[number];

export interface IInventoryItemDocument extends Document {
  code: string;
  name: string;
  nameAr?: string;
  category: ItemCategory;
  unit: string;
  description?: string;
  barcode?: string;
  sku?: string;
  isActive: boolean;
  isStockTracked: boolean;
  requiresBatch: boolean;
  requiresExpiry: boolean;
  reorderLevel: number;
  reorderQuantity: number;
  maxStockLevel?: number;
  preferredSupplier?: mongoose.Types.ObjectId;
  defaultUnitCost?: number;
  medicationRef?: mongoose.Types.ObjectId;
  nameNormalized?: string;
  createdBy?: mongoose.Types.ObjectId;
  updatedBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const inventoryItemSchema = new Schema<IInventoryItemDocument>(
  {
    code: {
      type: String,
      required: [true, 'رمز الصنف مطلوب'],
      unique: true,
      uppercase: true,
      trim: true,
      maxlength: [40, 'رمز الصنف يجب ألا يتجاوز 40 حرفًا'],
    },
    name: {
      type: String,
      required: [true, 'اسم الصنف مطلوب'],
      trim: true,
      maxlength: [200, 'اسم الصنف يجب ألا يتجاوز 200 حرف'],
    },
    nameAr: {
      type: String,
      trim: true,
      maxlength: [200, 'الاسم العربي يجب ألا يتجاوز 200 حرف'],
    },
    category: {
      type: String,
      enum: { values: ITEM_CATEGORIES, message: 'تصنيف غير صالح' },
      required: [true, 'تصنيف الصنف مطلوب'],
    },
    unit: {
      type: String,
      required: [true, 'وحدة القياس مطلوبة'],
      trim: true,
      maxlength: [30, 'وحدة القياس يجب ألا تتجاوز 30 حرفًا'],
    },
    description: {
      type: String,
      trim: true,
      maxlength: [1000, 'الوصف يجب ألا يتجاوز 1000 حرف'],
      default: '',
    },
    barcode: {
      type: String,
      trim: true,
      maxlength: [60, 'الباركود يجب ألا يتجاوز 60 حرفًا'],
    },
    sku: {
      type: String,
      trim: true,
      maxlength: [60, 'رمز SKU يجب ألا يتجاوز 60 حرفًا'],
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
    isStockTracked: {
      type: Boolean,
      default: true,
    },
    requiresBatch: {
      type: Boolean,
      default: false,
    },
    requiresExpiry: {
      type: Boolean,
      default: false,
    },
    reorderLevel: {
      type: Number,
      default: 0,
      min: [0, 'حد إعادة الطلب لا يمكن أن يكون سالبًا'],
    },
    reorderQuantity: {
      type: Number,
      default: 0,
      min: [0, 'كمية إعادة الطلب لا يمكن أن تكون سالبة'],
    },
    maxStockLevel: {
      type: Number,
      min: [0, 'الحد الأقصى للمخزون لا يمكن أن يكون سالبًا'],
    },
    preferredSupplier: { type: Schema.Types.ObjectId, ref: 'Supplier' },
    defaultUnitCost: moneyField({ min: 0, minMessage: 'تكلفة الوحدة الافتراضية لا يمكن أن تكون سالبة' }),
    medicationRef: { type: Schema.Types.ObjectId, ref: 'Medication' },
    nameNormalized: { type: String },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

inventoryItemSchema.pre('validate', function (next) {
  this.set('nameNormalized', (this.name || '').trim().toLowerCase().replace(/\s+/g, ' '));
  next();
});

inventoryItemSchema.index({ barcode: 1 }, { unique: true, sparse: true });
inventoryItemSchema.index({ sku: 1 }, { unique: true, sparse: true });
inventoryItemSchema.index({ category: 1, isActive: 1 });
inventoryItemSchema.index({ isActive: 1, nameNormalized: 1 });
inventoryItemSchema.index({ medicationRef: 1 }, { sparse: true });

inventoryItemSchema.set('toJSON', {
  transform(_doc, ret) {
    delete ret.nameNormalized;
    return ret;
  },
});

const InventoryItem =
  (mongoose.models.InventoryItem as mongoose.Model<IInventoryItemDocument>) ||
  mongoose.model<IInventoryItemDocument>('InventoryItem', inventoryItemSchema);

export default InventoryItem;
