import mongoose, { Schema, Document } from 'mongoose';

export interface IInsurancePolicyDocument extends Document {
  patient: mongoose.Types.ObjectId;
  insurer: mongoose.Types.ObjectId;
  plan: mongoose.Types.ObjectId;
  memberNumber: string;
  policyNumber?: string;
  holderName: string;
  holderNationalId?: string;
  relationship: 'self' | 'spouse' | 'child' | 'parent' | 'other';
  effectiveFrom: Date;
  effectiveTo: Date;
  status: 'active' | 'expired' | 'suspended' | 'cancelled';
  coveragePercent?: number;
  copay?: number;
  deductibleRemaining?: number;
  annualLimitRemaining?: number;
  priority: number;
  notes?: string;
  createdAt: Date;
  updatedAt: Date;
}

const insurancePolicySchema = new Schema<IInsurancePolicyDocument>(
  {
    patient: {
      type: Schema.Types.ObjectId,
      ref: 'Patient',
      required: [true, 'المريض مطلوب'],
    },
    insurer: {
      type: Schema.Types.ObjectId,
      ref: 'InsuranceCompany',
      required: [true, 'شركة التأمين مطلوبة'],
    },
    plan: {
      type: Schema.Types.ObjectId,
      ref: 'InsurancePlan',
      required: [true, 'خطة التأمين مطلوبة'],
    },
    memberNumber: {
      type: String,
      required: [true, 'رقم العضوية مطلوب'],
      trim: true,
    },
    policyNumber: {
      type: String,
      trim: true,
    },
    holderName: {
      type: String,
      required: [true, 'اسم حامل البوليصة مطلوب'],
      trim: true,
      maxlength: [200, 'اسم حامل البوليصة يجب ألا يتجاوز 200 حرف'],
    },
    holderNationalId: {
      type: String,
      trim: true,
    },
    relationship: {
      type: String,
      enum: ['self', 'spouse', 'child', 'parent', 'other'],
      required: [true, 'صلة القرابة مطلوبة'],
      default: 'self',
    },
    effectiveFrom: {
      type: Date,
      required: [true, 'تاريخ بدء السريان مطلوب'],
    },
    effectiveTo: {
      type: Date,
      required: [true, 'تاريخ انتهاء السريان مطلوب'],
    },
    status: {
      type: String,
      enum: ['active', 'expired', 'suspended', 'cancelled'],
      required: [true, 'حالة البوليصة مطلوبة'],
      default: 'active',
    },
    coveragePercent: {
      type: Number,
      min: [0, 'نسبة التغطية لا يمكن أن تكون أقل من 0'],
      max: [100, 'نسبة التغطية لا يمكن أن تتجاوز 100'],
    },
    copay: {
      type: Number,
      min: [0, 'الcopay لا يمكن أن يكون سالبًا'],
    },
    deductibleRemaining: {
      type: Number,
      min: [0, 'المتبقي من deductible لا يمكن أن يكون سالبًا'],
    },
    annualLimitRemaining: {
      type: Number,
    },
    priority: {
      type: Number,
      default: 1,
    },
    notes: {
      type: String,
      trim: true,
      maxlength: [1000, 'الملاحظات يجب ألا تتجاوز 1000 حرف'],
    },
  },
  { timestamps: true }
);

insurancePolicySchema.index({ patient: 1, status: 1 });
insurancePolicySchema.index({ memberNumber: 1 });
insurancePolicySchema.index({ policyNumber: 1 }, { sparse: true, unique: true });
insurancePolicySchema.index({ insurer: 1, memberNumber: 1 });
insurancePolicySchema.index({ effectiveFrom: 1 });
insurancePolicySchema.index({ effectiveTo: 1 });

const InsurancePolicy =
  (mongoose.models.InsurancePolicy as mongoose.Model<IInsurancePolicyDocument>) ||
  mongoose.model<IInsurancePolicyDocument>('InsurancePolicy', insurancePolicySchema);

export default InsurancePolicy;
