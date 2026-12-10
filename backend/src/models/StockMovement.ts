import mongoose, { Schema, Document } from 'mongoose';
import { moneyField } from '../utils/money';

export const MOVEMENT_TYPES = [
  'RECEIPT',
  'TRANSFER_OUT',
  'TRANSFER_IN',
  'DISPENSE',
  'CONSUMPTION',
  'ADJUSTMENT_IN',
  'ADJUSTMENT_OUT',
  'RETURN',
  'DAMAGE',
  'EXPIRY',
] as const;
export type MovementType = (typeof MOVEMENT_TYPES)[number];

export interface IStockMovementDocument extends Document {
  movementNumber: string;
  item: mongoose.Types.ObjectId;
  warehouse: mongoose.Types.ObjectId;
  batch?: mongoose.Types.ObjectId;
  type: MovementType;
  quantity: number;
  unitCost?: number;
  referenceType?: string;
  referenceId?: mongoose.Types.ObjectId;
  reason?: string;
  performedBy: mongoose.Types.ObjectId;
  createdAt: Date;
}

const stockMovementSchema = new Schema<IStockMovementDocument>(
  {
    movementNumber: {
      type: String,
      required: [true, 'رقم الحركة مطلوب'],
      unique: true,
      uppercase: true,
    },
    item: { type: Schema.Types.ObjectId, ref: 'InventoryItem', required: true },
    warehouse: { type: Schema.Types.ObjectId, ref: 'Warehouse', required: true },
    batch: { type: Schema.Types.ObjectId, ref: 'StockBatch' },
    type: {
      type: String,
      enum: { values: MOVEMENT_TYPES, message: 'نوع الحركة غير صالح' },
      required: [true, 'نوع الحركة مطلوب'],
      index: true,
    },
    quantity: {
      type: Number,
      required: true,
      min: [1, 'الكمية يجب أن تكون أكبر من صفر'],
    },
    unitCost: moneyField({ min: 0, minMessage: 'تكلفة الوحدة لا يمكن أن تكون سالبة' }),
    referenceType: { type: String },
    referenceId: { type: Schema.Types.ObjectId },
    reason: {
      type: String,
      trim: true,
      maxlength: [500, 'السبب يجب ألا يتجاوز 500 حرف'],
    },
    performedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    createdAt: { type: Date, default: Date.now },
  },
  { timestamps: false }
);

stockMovementSchema.index({ item: 1, warehouse: 1, createdAt: -1 });
stockMovementSchema.index({ batch: 1, createdAt: -1 });
stockMovementSchema.index({ type: 1, createdAt: -1 });
stockMovementSchema.index({ referenceType: 1, referenceId: 1 });

stockMovementSchema.pre(['updateOne', 'findOneAndUpdate', 'deleteOne', 'deleteMany', 'findOneAndDelete'], function (next) {
  next(new Error('StockMovement is append-only'));
});

const StockMovement =
  (mongoose.models.StockMovement as mongoose.Model<IStockMovementDocument>) ||
  mongoose.model<IStockMovementDocument>('StockMovement', stockMovementSchema);

export default StockMovement;
