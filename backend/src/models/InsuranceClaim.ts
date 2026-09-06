import mongoose, { Schema, Document } from 'mongoose';

export type ClaimStatus = 'draft' | 'ready' | 'submitted' | 'accepted' | 'partially_approved' | 'approved' | 'rejected' | 'cancelled';
export type ClaimLineType = 'service' | 'diagnostic' | 'medication' | 'other';
export type ClaimLineStatus = 'pending' | 'approved' | 'partially_approved' | 'rejected';

export interface IClaimLine {
  lineType: ClaimLineType;
  sourceRef?: mongoose.Types.ObjectId;
  sourceModel?: string;
  descriptionSnapshot: string;
  codeSnapshot?: string;
  quantity: number;
  unitPrice: number;
  grossAmount: number;
  requestedAmount: number;
  approvedAmount: number;
  rejectedAmount: number;
  patientAmount: number;
  lineStatus: ClaimLineStatus;
  rejectionReason?: string;
}

export interface IClaimTotals {
  totalBilled: number;
  totalApproved: number;
  totalRejected: number;
  patientResponsibility: number;
  insurerResponsibility: number;
}

export interface IInsuranceClaimDocument extends Document {
  claimNumber: string;
  patient: mongoose.Types.ObjectId;
  policy: mongoose.Types.ObjectId;
  eligibility?: mongoose.Types.ObjectId;
  appointment?: mongoose.Types.ObjectId;
  visit?: mongoose.Types.ObjectId;
  invoice?: mongoose.Types.ObjectId;
  claimDate: Date;
  serviceFrom?: Date;
  serviceTo?: Date;
  status: ClaimStatus;
  totals: IClaimTotals;
  lines: IClaimLine[];
  diagnosisCodes: string[];
  notes?: string;
  submittedAt?: Date;
  submittedBy?: mongoose.Types.ObjectId;
  decidedAt?: Date;
  decidedBy?: mongoose.Types.ObjectId;
  rejectionReason?: string;
  approvalReference?: string;
  createdAt: Date;
  updatedAt: Date;
}

const claimLineSchema = new Schema<IClaimLine>(
  {
    lineType: {
      type: String,
      enum: ['service', 'diagnostic', 'medication', 'other'],
      required: true,
    },
    sourceRef: {
      type: Schema.Types.ObjectId,
      refPath: 'lines.sourceModel',
    },
    sourceModel: {
      type: String,
      enum: ['Service', 'DiagnosticOrder', 'Dispensing'],
    },
    descriptionSnapshot: {
      type: String,
      required: true,
      trim: true,
      maxlength: 500,
    },
    codeSnapshot: {
      type: String,
      trim: true,
      maxlength: 100,
    },
    quantity: {
      type: Number,
      required: true,
      min: [1, 'الكمية يجب أن تكون 1 على الأقل'],
    },
    unitPrice: {
      type: Number,
      required: true,
      min: [0, 'سعر الوحدة لا يمكن أن يكون سالبًا'],
    },
    grossAmount: {
      type: Number,
      required: true,
      min: [0, 'المبلغ الإجمالي لا يمكن أن يكون سالبًا'],
    },
    requestedAmount: {
      type: Number,
      required: true,
      min: [0, 'المبلغ المطلوب لا يمكن أن يكون سالبًا'],
    },
    approvedAmount: {
      type: Number,
      default: 0,
      min: [0, 'المبلغ المعتمد لا يمكن أن يكون سالبًا'],
    },
    rejectedAmount: {
      type: Number,
      default: 0,
      min: [0, 'المبلغ المرفوض لا يمكن أن يكون سالبًا'],
    },
    patientAmount: {
      type: Number,
      default: 0,
      min: [0, 'مبلغ المريض لا يمكن أن يكون سالبًا'],
    },
    lineStatus: {
      type: String,
      enum: ['pending', 'approved', 'partially_approved', 'rejected'],
      required: true,
      default: 'pending',
    },
    rejectionReason: {
      type: String,
      trim: true,
      maxlength: 500,
    },
  },
  { _id: true }
);

const claimTotalsSchema = new Schema<IClaimTotals>(
  {
    totalBilled: { type: Number, default: 0 },
    totalApproved: { type: Number, default: 0 },
    totalRejected: { type: Number, default: 0 },
    patientResponsibility: { type: Number, default: 0 },
    insurerResponsibility: { type: Number, default: 0 },
  },
  { _id: false }
);

const insuranceClaimSchema = new Schema<IInsuranceClaimDocument>(
  {
    claimNumber: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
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
    eligibility: {
      type: Schema.Types.ObjectId,
      ref: 'Eligibility',
    },
    appointment: {
      type: Schema.Types.ObjectId,
      ref: 'Appointment',
      unique: true,
      sparse: true,
    },
    visit: {
      type: Schema.Types.ObjectId,
      ref: 'Visit',
      unique: true,
      sparse: true,
    },
    invoice: {
      type: Schema.Types.ObjectId,
      ref: 'Invoice',
    },
    claimDate: {
      type: Date,
      required: true,
      default: Date.now,
    },
    serviceFrom: { type: Date },
    serviceTo: { type: Date },
    status: {
      type: String,
      enum: ['draft', 'ready', 'submitted', 'accepted', 'partially_approved', 'approved', 'rejected', 'cancelled'],
      required: true,
      default: 'draft',
    },
    totals: {
      type: claimTotalsSchema,
      default: {},
    },
    lines: {
      type: [claimLineSchema],
      required: true,
      validate: [
        {
          validator: (lines: IClaimLine[]) => lines.length >= 1,
          message: 'المطالبة يجب أن تحتوي على سطر واحد على الأقل',
        },
        {
          validator: (lines: IClaimLine[]) => lines.length <= 100,
          message: 'المطالبة يجب ألا تتجاوز 100 سطر',
        },
      ],
    },
    diagnosisCodes: {
      type: [String],
      validate: [
        {
          validator: (codes: string[]) => codes.length <= 20,
          message: 'أكواد التشخيص يجب ألا تتجاوز 20 عنصرًا',
        },
      ],
    },
    notes: {
      type: String,
      trim: true,
      maxlength: 2000,
    },
    submittedAt: { type: Date },
    submittedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
    },
    decidedAt: { type: Date },
    decidedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
    },
    rejectionReason: {
      type: String,
      trim: true,
      maxlength: 1000,
    },
    approvalReference: {
      type: String,
      trim: true,
      maxlength: 200,
    },
  },
  { timestamps: true }
);

insuranceClaimSchema.index({ patient: 1, createdAt: -1 });
insuranceClaimSchema.index({ policy: 1, createdAt: -1 });
insuranceClaimSchema.index({ status: 1, createdAt: -1 });

insuranceClaimSchema.pre('validate', function (next) {
  const now = this.claimDate || new Date();
  if (!this.serviceFrom) {
    this.serviceFrom = now;
  }
  if (!this.serviceTo) {
    this.serviceTo = now;
  }
  next();
});

const InsuranceClaim = (mongoose.models.InsuranceClaim as mongoose.Model<IInsuranceClaimDocument>) || mongoose.model<IInsuranceClaimDocument>('InsuranceClaim', insuranceClaimSchema);

export default InsuranceClaim;
