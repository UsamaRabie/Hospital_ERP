import mongoose, { Schema, Document } from 'mongoose';

export interface ISupplierDocument extends Document {
  code: string;
  name: string;
  nameAr?: string;
  phone: string;
  email?: string;
  address?: string;
  taxNumber?: string;
  contactPerson?: string;
  isActive: boolean;
  notes?: string;
  nameNormalized?: string;
  createdAt: Date;
  updatedAt: Date;
}

function normalizeSupplierName(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, ' ');
}

const supplierSchema = new Schema<ISupplierDocument>(
  {
    code: {
      type: String,
      required: [true, 'رمز المورد مطلوب'],
      unique: true,
      uppercase: true,
      trim: true,
      maxlength: [30, 'رمز المورد يجب ألا يتجاوز 30 حرفًا'],
    },
    name: {
      type: String,
      required: [true, 'اسم المورد مطلوب'],
      trim: true,
      maxlength: [200, 'اسم المورد يجب ألا يتجاوز 200 حرف'],
    },
    nameAr: {
      type: String,
      trim: true,
      maxlength: [200, 'الاسم العربي يجب ألا يتجاوز 200 حرف'],
    },
    phone: {
      type: String,
      required: [true, 'رقم الهاتف مطلوب'],
      trim: true,
      maxlength: [30, 'رقم الهاتف يجب ألا يتجاوز 30 حرفًا'],
    },
    email: {
      type: String,
      trim: true,
      maxlength: [150, 'البريد الإلكتروني يجب ألا يتجاوز 150 حرفًا'],
      lowercase: true,
    },
    address: {
      type: String,
      trim: true,
      maxlength: [500, 'العنوان يجب ألا يتجاوز 500 حرف'],
    },
    taxNumber: {
      type: String,
      trim: true,
      maxlength: [30, 'الرقم الضريبي يجب ألا يتجاوز 30 حرفًا'],
    },
    contactPerson: {
      type: String,
      trim: true,
      maxlength: [150, 'اسم جهة الاتصال يجب ألا يتجاوز 150 حرفًا'],
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
    notes: {
      type: String,
      trim: true,
      maxlength: [1000, 'الملاحظات يجب ألا تتجاوز 1000 حرف'],
    },
    nameNormalized: { type: String },
  },
  { timestamps: true }
);

supplierSchema.pre('validate', function (next) {
  this.set('nameNormalized', normalizeSupplierName(this.name || ''));
  next();
});

supplierSchema.index({ nameNormalized: 1 });
supplierSchema.index({ isActive: 1, nameNormalized: 1 });

supplierSchema.set('toJSON', {
  transform(_doc, ret) {
    delete ret.nameNormalized;
    return ret;
  },
});

const Supplier =
  (mongoose.models.Supplier as mongoose.Model<ISupplierDocument>) ||
  mongoose.model<ISupplierDocument>('Supplier', supplierSchema);

export default Supplier;
