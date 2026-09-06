import mongoose, { Schema, Document } from 'mongoose';
import { nextInsuranceCompanyCode } from '../services/counterService';

export interface IInsuranceCompanyDocument extends Document {
  name: string;
  code: string;
  licenseNumber?: string;
  contactName?: string;
  phone?: string;
  email?: string;
  address?: string;
  isActive: boolean;
  notes?: string;
  createdAt: Date;
  updatedAt: Date;
}

const insuranceCompanySchema = new Schema<IInsuranceCompanyDocument>(
  {
    name: {
      type: String,
      required: [true, 'اسم شركة التأمين مطلوب'],
      trim: true,
      maxlength: [200, 'اسم شركة التأمين يجب ألا يتجاوز 200 حرف'],
    },
    code: {
      type: String,
      unique: true,
      trim: true,
    },
    licenseNumber: {
      type: String,
      trim: true,
      maxlength: [100, 'رقم الترخيص يجب ألا يتجاوز 100 حرف'],
    },
    contactName: {
      type: String,
      trim: true,
      maxlength: [200, 'اسم جهة الاتصال يجب ألا يتجاوز 200 حرف'],
    },
    phone: {
      type: String,
      trim: true,
      maxlength: [30, 'رقم الهاتف يجب ألا يتجاوز 30 حرفًا'],
    },
    email: {
      type: String,
      trim: true,
      lowercase: true,
      maxlength: [150, 'البريد الإلكتروني يجب ألا يتجاوز 150 حرفًا'],
    },
    address: {
      type: String,
      trim: true,
      maxlength: [500, 'العنوان يجب ألا يتجاوز 500 حرف'],
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    notes: {
      type: String,
      trim: true,
      maxlength: [1000, 'الملاحظات يجب ألا تتجاوز 1000 حرف'],
    },
  },
  { timestamps: true }
);

insuranceCompanySchema.pre('validate', async function (next) {
  if (!this.code) {
    this.code = await nextInsuranceCompanyCode();
  }
  next();
});

insuranceCompanySchema.index({ name: 1 }, { unique: true });
insuranceCompanySchema.index({ isActive: 1 });

const InsuranceCompany =
  (mongoose.models.InsuranceCompany as mongoose.Model<IInsuranceCompanyDocument>) ||
  mongoose.model<IInsuranceCompanyDocument>('InsuranceCompany', insuranceCompanySchema);

export default InsuranceCompany;
