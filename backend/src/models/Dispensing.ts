import mongoose, { Schema, Document } from 'mongoose';
import { moneyField } from '../utils/money';
import { IPrescriptionItemSnapshot } from './Prescription';

/* Dispensing is a separate bounded entity (see PHARMACY-ARCHITECTURE.md):
   the operational record of what the pharmacy actually gave. It references
   prescription items, never embeds them by value alone. NO money fields. */

export type DispensingStatus = 'completed' | 'cancelled';

export interface IDispensingItem {
  prescriptionItemId: mongoose.Types.ObjectId;
  medicationId?: mongoose.Types.ObjectId;
  snapshot: IPrescriptionItemSnapshot & { medication: string };
  prescribedQuantity: number;
  dispensedQuantity: number;
  /** Remaining on the prescription item right after this dispensing. */
  remainingAfter: number;
}

export interface IStockAllocation {
  batchId: mongoose.Types.ObjectId;
  batchNumber: string;
  quantity: number;
  unitCost?: number;
}

export interface IDispensingDocument extends Document {
  prescriptionId: mongoose.Types.ObjectId;
  patientId: mongoose.Types.ObjectId;
  branch?: mongoose.Types.ObjectId;
  status: DispensingStatus;
  items: IDispensingItem[];
  dispensedBy: mongoose.Types.ObjectId;
  /** Client-supplied retry key — unique sparse index makes retries idempotent. */
  idempotencyKey?: string;
  /** Phase 9: batch-level allocation records from inventory deduction. */
  stockAllocations?: IStockAllocation[];
  completedAt?: Date;
  cancelledAt?: Date;
  cancelReason?: string;
  cancelledBy?: mongoose.Types.ObjectId;
  notes?: string;
  createdAt: Date;
  updatedAt: Date;
}

const dispensingItemSchema = new Schema<IDispensingItem>(
  {
    prescriptionItemId: {
      type: Schema.Types.ObjectId,
      required: true,
    },
    medicationId: { type: Schema.Types.ObjectId, ref: 'Medication' },
    snapshot: {
      medication: { type: String, required: true, trim: true, maxlength: 300 },
      code: { type: String, trim: true },
      genericName: { type: String, trim: true },
      brandName: { type: String, trim: true },
      strength: { type: String, trim: true },
      dosageForm: { type: String, trim: true },
      route: { type: String, trim: true },
    },
    prescribedQuantity: {
      type: Number,
      required: true,
      min: [1, 'الكمية الموصوفة يجب أن تكون 1 على الأقل'],
    },
    dispensedQuantity: {
      type: Number,
      required: true,
      min: [1, 'الكمية المصروفة يجب أن تكون 1 على الأقل'],
      validate: {
        validator: Number.isInteger,
        message: 'الكمية المصروفة يجب أن تكون رقمًا صحيحًا',
      },
    },
    remainingAfter: {
      type: Number,
      required: true,
      min: [0, 'الكمية المتبقية لا يمكن أن تكون سالبة'],
    },
  },
  { _id: true }
);

const dispensingSchema = new Schema<IDispensingDocument>(
  {
    prescriptionId: {
      type: Schema.Types.ObjectId,
      ref: 'Prescription',
      required: true,
      index: true,
    },
    patientId: {
      type: Schema.Types.ObjectId,
      ref: 'Patient',
      required: true,
      index: true,
    },
    branch: { type: Schema.Types.ObjectId, ref: 'Branch' },
    status: {
      type: String,
      enum: ['completed', 'cancelled'],
      default: 'completed',
      index: true,
    },
    items: {
      type: [dispensingItemSchema],
      validate: [
        {
          validator: (items: IDispensingItem[]) => items.length > 0,
          message: 'عملية الصرف يجب أن تحتوي على صنف واحد على الأقل',
        },
        {
          validator: (items: IDispensingItem[]) => items.length <= 30,
          message: 'عملية الصرف يجب ألا تتجاوز 30 صنفًا',
        },
      ],
    },
    dispensedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    idempotencyKey: {
      type: String,
      unique: true,
      sparse: true,
      trim: true,
      maxlength: 100,
    },
    completedAt: { type: Date },
    cancelledAt: { type: Date },
    cancelReason: { type: String, trim: true, maxlength: 500 },
    cancelledBy: { type: Schema.Types.ObjectId, ref: 'User' },
    notes: { type: String, trim: true, maxlength: 1000 },
    stockAllocations: {
      type: [
        new Schema<IStockAllocation>(
          {
            batchId: { type: Schema.Types.ObjectId, required: true, ref: 'StockBatch' },
            batchNumber: { type: String, required: true, trim: true },
            quantity: { type: Number, required: true, min: [1, 'كمية التخصيص يجب أن تكون 1 على الأقل'] },
            unitCost: moneyField({ min: 0, minMessage: 'تكلفة الوحدة لا يمكن أن تكون سالبة' }),
          },
          { _id: false }
        ),
      ],
      default: undefined,
    },
  },
  { timestamps: true }
);

dispensingSchema.index({ patientId: 1, createdAt: -1 });
dispensingSchema.index({ status: 1, createdAt: -1 });

export default mongoose.model<IDispensingDocument>('Dispensing', dispensingSchema);
