import mongoose, { Schema, Document } from 'mongoose';

export interface ISupplierEvaluationDocument extends Document {
  evaluationNumber: string;
  supplier: mongoose.Types.ObjectId;
  purchaseOrder?: mongoose.Types.ObjectId;
  goodsReceipt?: mongoose.Types.ObjectId;
  evaluationDate: Date;
  evaluatedBy: mongoose.Types.ObjectId;
  qualityScore: number;
  deliveryScore: number;
  priceScore: number;
  serviceScore: number;
  complianceScore: number;
  overallScore: number;
  comments?: string;
  createdAt: Date;
  updatedAt: Date;
}

const supplierEvaluationSchema = new Schema<ISupplierEvaluationDocument>(
  {
    evaluationNumber: {
      type: String,
      required: [true, 'رقم التقييم مطلوب'],
      unique: true,
      uppercase: true,
    },
    supplier: { type: Schema.Types.ObjectId, ref: 'Supplier', required: true, index: true },
    purchaseOrder: { type: Schema.Types.ObjectId, ref: 'PurchaseOrder' },
    goodsReceipt: { type: Schema.Types.ObjectId, ref: 'GoodsReceipt' },
    evaluationDate: { type: Date, default: Date.now },
    evaluatedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    qualityScore: {
      type: Number,
      required: true,
      min: [0, 'درجة الجودة لا يمكن أن تكون سالبة'],
      max: [100, 'درجة الجودة لا يمكن أن تتجاوز 100'],
    },
    deliveryScore: {
      type: Number,
      required: true,
      min: [0, 'درجة التسليم لا يمكن أن تكون سالبة'],
      max: [100, 'درجة التسليم لا يمكن أن تتجاوز 100'],
    },
    priceScore: {
      type: Number,
      required: true,
      min: [0, 'درجة السعر لا يمكن أن تكون سالبة'],
      max: [100, 'درجة السعر لا يمكن أن تتجاوز 100'],
    },
    serviceScore: {
      type: Number,
      required: true,
      min: [0, 'درجة الخدمة لا يمكن أن تكون سالبة'],
      max: [100, 'درجة الخدمة لا يمكن أن تتجاوز 100'],
    },
    complianceScore: {
      type: Number,
      required: true,
      min: [0, 'درجة الامتثال لا يمكن أن تكون سالبة'],
      max: [100, 'درجة الامتثال لا يمكن أن تتجاوز 100'],
    },
    overallScore: {
      type: Number,
      min: 0,
      max: 100,
      default: 0,
    },
    comments: { type: String, trim: true, maxlength: 2000 },
  },
  { timestamps: true }
);

supplierEvaluationSchema.index({ supplier: 1, evaluationDate: -1 });

supplierEvaluationSchema.pre('save', function (next) {
  this.overallScore = Math.round(
    (this.qualityScore * 0.3 +
      this.deliveryScore * 0.25 +
      this.priceScore * 0.2 +
      this.serviceScore * 0.15 +
      this.complianceScore * 0.1) * 100
  ) / 100;
  next();
});

const SupplierEvaluation =
  (mongoose.models.SupplierEvaluation as mongoose.Model<ISupplierEvaluationDocument>) ||
  mongoose.model<ISupplierEvaluationDocument>('SupplierEvaluation', supplierEvaluationSchema);

export default SupplierEvaluation;
