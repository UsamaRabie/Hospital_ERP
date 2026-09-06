import mongoose, { Schema, Document } from 'mongoose';

export const WAREHOUSE_TYPES = ['main', 'pharmacy', 'laboratory', 'radiology', 'emergency', 'storage', 'other'] as const;
export type WarehouseType = (typeof WAREHOUSE_TYPES)[number];

export interface IWarehouseDocument extends Document {
  code: string;
  name: string;
  nameAr?: string;
  type: WarehouseType;
  location?: string;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const warehouseSchema = new Schema<IWarehouseDocument>(
  {
    code: {
      type: String,
      required: [true, 'رمز المستودع مطلوب'],
      unique: true,
      uppercase: true,
      trim: true,
      maxlength: [30, 'رمز المستودع يجب ألا يتجاوز 30 حرفًا'],
    },
    name: {
      type: String,
      required: [true, 'اسم المستودع مطلوب'],
      trim: true,
      maxlength: [200, 'اسم المستودع يجب ألا يتجاوز 200 حرف'],
    },
    nameAr: {
      type: String,
      trim: true,
      maxlength: [200, 'الاسم العربي يجب ألا يتجاوز 200 حرف'],
    },
    type: {
      type: String,
      enum: { values: WAREHOUSE_TYPES, message: 'نوع المستودع غير صالح' },
      required: [true, 'نوع المستودع مطلوب'],
    },
    location: {
      type: String,
      trim: true,
      maxlength: [300, 'الموقع يجب ألا يتجاوز 300 حرف'],
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
  },
  { timestamps: true }
);

warehouseSchema.index({ isActive: 1, name: 1 });

const Warehouse =
  (mongoose.models.Warehouse as mongoose.Model<IWarehouseDocument>) ||
  mongoose.model<IWarehouseDocument>('Warehouse', warehouseSchema);

export default Warehouse;
