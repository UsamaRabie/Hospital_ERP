import mongoose, { Schema, Document } from 'mongoose';

export const TF_STATUSES = ['draft', 'requested', 'approved', 'in_transit', 'received', 'cancelled'] as const;
export type TFStatus = (typeof TF_STATUSES)[number];

export interface ITransferLine {
  item: mongoose.Types.ObjectId;
  batch?: mongoose.Types.ObjectId;
  quantity: number;
  receivedQuantity?: number;
}

export interface IStockTransferDocument extends Document {
  transferNumber: string;
  fromWarehouse: mongoose.Types.ObjectId;
  toWarehouse: mongoose.Types.ObjectId;
  lines: ITransferLine[];
  status: TFStatus;
  reason?: string;
  requestedBy: mongoose.Types.ObjectId;
  approvedBy?: mongoose.Types.ObjectId;
  dispatchedBy?: mongoose.Types.ObjectId;
  dispatchedAt?: Date;
  receivedBy?: mongoose.Types.ObjectId;
  receivedAt?: Date;
  cancelledAt?: Date;
  cancelReason?: string;
  createdAt: Date;
  updatedAt: Date;
}

const tfLineSchema = new Schema<ITransferLine>(
  {
    item: { type: Schema.Types.ObjectId, ref: 'InventoryItem', required: true },
    batch: { type: Schema.Types.ObjectId, ref: 'StockBatch' },
    quantity: {
      type: Number,
      required: true,
      min: [1, 'الكمية يجب أن تكون 1 على الأقل'],
    },
    receivedQuantity: {
      type: Number,
      min: [0, 'الكمية المستلمة لا يمكن أن تكون سالبة'],
    },
  },
  { _id: true }
);

const stockTransferSchema = new Schema<IStockTransferDocument>(
  {
    transferNumber: {
      type: String,
      required: [true, 'رقم التحويل مطلوب'],
      unique: true,
      uppercase: true,
    },
    fromWarehouse: { type: Schema.Types.ObjectId, ref: 'Warehouse', required: true },
    toWarehouse: { type: Schema.Types.ObjectId, ref: 'Warehouse', required: true },
    lines: {
      type: [tfLineSchema],
      validate: {
        validator: (v: any[]) => v.length > 0,
        message: 'يجب إضافة صنف واحد على الأقل',
      },
    },
    status: {
      type: String,
      enum: { values: TF_STATUSES, message: 'حالة التحويل غير صالحة' },
      default: 'draft',
      index: true,
    },
    reason: {
      type: String,
      trim: true,
      maxlength: [500, 'السبب يجب ألا يتجاوز 500 حرف'],
    },
    requestedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    approvedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    dispatchedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    dispatchedAt: { type: Date },
    receivedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    receivedAt: { type: Date },
    cancelledAt: { type: Date },
    cancelReason: {
      type: String,
      trim: true,
      maxlength: [500, 'سبب الإلغاء يجب ألا يتجاوز 500 حرف'],
    },
  },
  { timestamps: true }
);

stockTransferSchema.index({ status: 1, createdAt: -1 });
stockTransferSchema.index({ fromWarehouse: 1, createdAt: -1 });
stockTransferSchema.index({ toWarehouse: 1, createdAt: -1 });

const StockTransfer =
  (mongoose.models.StockTransfer as mongoose.Model<IStockTransferDocument>) ||
  mongoose.model<IStockTransferDocument>('StockTransfer', stockTransferSchema);

export default StockTransfer;
