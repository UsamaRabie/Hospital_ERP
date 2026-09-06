import mongoose, { Schema, Document } from 'mongoose';

export interface IInsurancePlanDocument extends Document {
  insurer: mongoose.Types.ObjectId;
  name: string;
  code: string;
  planType: 'basic' | 'standard' | 'premium' | 'corporate';
  coveragePercent: number;
  annualLimit?: number;
  visitLimit?: number;
  deductible?: number;
  copay?: number;
  isActive: boolean;
  notes?: string;
  createdAt: Date;
  updatedAt: Date;
}

const insurancePlanSchema = new Schema<IInsurancePlanDocument>(
  {
    insurer: {
      type: Schema.Types.ObjectId,
      ref: 'InsuranceCompany',
      required: [true, 'شركة التأمين مطلوبة'],
    },
    name: {
      type: String,
      required: [true, 'اسم الخطة مطلوب'],
      trim: true,
      maxlength: [200, 'اسم الخطة يجب ألا يتجاوز 200 حرف'],
    },
    code: {
      type: String,
      required: [true, 'رمز الخطة مطلوب'],
      trim: true,
    },
    planType: {
      type: String,
      enum: ['basic', 'standard', 'premium', 'corporate'],
      required: [true, 'نوع الخطة مطلوب'],
      default: 'basic',
    },
    coveragePercent: {
      type: Number,
      default: 70,
      min: [0, 'نسبة التغطية لا يمكن أن تكون أقل من 0'],
      max: [100, 'نسبة التغطية لا يمكن أن تتجاوز 100'],
    },
    annualLimit: {
      type: Number,
      min: [0, 'الحد السنوي لا يمكن أن يكون سالبًا'],
    },
    visitLimit: {
      type: Number,
      min: [0, 'حد الزيارات لا يمكن أن يكون سالبًا'],
    },
    deductible: {
      type: Number,
      min: [0, 'الdeductible لا يمكن أن يكون سالبًا'],
    },
    copay: {
      type: Number,
      min: [0, 'الcopay لا يمكن أن يكون سالبًا'],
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

insurancePlanSchema.index({ insurer: 1, code: 1 }, { unique: true });
insurancePlanSchema.index({ insurer: 1, isActive: 1 });

const InsurancePlan =
  (mongoose.models.InsurancePlan as mongoose.Model<IInsurancePlanDocument>) ||
  mongoose.model<IInsurancePlanDocument>('InsurancePlan', insurancePlanSchema);

export default InsurancePlan;
