import mongoose, { Schema, Document } from 'mongoose';

export type EligibilityStatus = 'eligible' | 'not_eligible' | 'expired' | 'unknown';
export type EligibilitySource = 'manual' | 'internal';

export interface IEligibilityDocument extends Document {
  patient: mongoose.Types.ObjectId;
  policy: mongoose.Types.ObjectId;
  checkedAt: Date;
  checkedBy: mongoose.Types.ObjectId;
  status: EligibilityStatus;
  source: EligibilitySource;
  notes?: string;
  createdAt: Date;
  updatedAt: Date;
}

const eligibilitySchema = new Schema<IEligibilityDocument>(
  {
    patient: {
      type: Schema.Types.ObjectId,
      ref: 'Patient',
      required: true,
    },
    policy: {
      type: Schema.Types.ObjectId,
      ref: 'InsurancePolicy',
      required: true,
    },
    checkedAt: {
      type: Date,
      default: Date.now,
    },
    checkedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    status: {
      type: String,
      enum: ['eligible', 'not_eligible', 'expired', 'unknown'],
      required: true,
    },
    source: {
      type: String,
      enum: ['manual', 'internal'],
      required: true,
      default: 'manual',
    },
    notes: {
      type: String,
      trim: true,
      maxlength: 1000,
    },
  },
  { timestamps: true }
);

eligibilitySchema.index({ patient: 1, checkedAt: -1 });
eligibilitySchema.index({ policy: 1, checkedAt: -1 });
eligibilitySchema.index({ patient: 1, policy: 1, checkedAt: -1 });

const Eligibility = (mongoose.models.Eligibility as mongoose.Model<IEligibilityDocument>) || mongoose.model<IEligibilityDocument>('Eligibility', eligibilitySchema);

export default Eligibility;
