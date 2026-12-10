import mongoose, { Schema, Document } from 'mongoose';
import { decimalJson } from './plugins/decimalJson';
import { moneyField } from '../utils/money';

/* COLLECTION RECORD — an internal accounting fact:
   "staff member X recorded that amount Y was physically received for invoice Z".
   The hospital's own terminal/hardware handles the actual payment processing;
   this ERP never contacts any external payment service. */

export type PaymentMethod = 'cash' | 'card' | 'bank_transfer' | 'other';
export type PaymentStatus = 'completed' | 'reversed';

export interface IPaymentDocument extends Document {
  /* Accounting number of the collection record */
  paymentNumber: string;
  /* Printable receipt number issued with this collection */
  receiptNumber?: string;
  invoice: mongoose.Types.ObjectId;
  patient: mongoose.Types.ObjectId;
  amount: number;
  method: PaymentMethod;
  receivedBy: mongoose.Types.ObjectId;
  receivedAt: Date;
  referenceNumber?: string;
  notes?: string;

  status: PaymentStatus;
  reversedAt?: Date;
  reversedBy?: mongoose.Types.ObjectId;
  reversalReason?: string;

  currency: string;
  /* Optional client-supplied idempotency key (unique) so a retried request
     can never create a second collection for the same logical operation. */
  idempotencyKey?: string;
  createdAt: Date;
  updatedAt: Date;
}

const PAYMENT_METHODS: PaymentMethod[] = ['cash', 'card', 'bank_transfer', 'other'];

const paymentSchema = new Schema<IPaymentDocument>(
  {
    /* Assigned immediately after creation via atomic counter — unique index is the guard */
    paymentNumber: { type: String, unique: true },
    receiptNumber: { type: String, unique: true, sparse: true },

    invoice: { type: Schema.Types.ObjectId, ref: 'Invoice', required: true },
    patient: { type: Schema.Types.ObjectId, ref: 'Patient', required: true, index: true },

    amount: moneyField({ required: true, min: 0.01 }),

    method: { type: String, enum: PAYMENT_METHODS, required: true, index: true },

    receivedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    receivedAt: { type: Date, default: Date.now },

    referenceNumber: { type: String, trim: true, maxlength: 100 },
    notes: { type: String, trim: true, maxlength: 500 },

    /* Controlled reversal keeps history immutable — original stays readable forever */
    status: { type: String, enum: ['completed', 'reversed'], default: 'completed', index: true },
    reversedAt: { type: Date },
    reversedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    reversalReason: { type: String, trim: true, maxlength: 500 },

    currency: { type: String, enum: ['EGP', 'SAR', 'USD'], default: 'SAR' },
    idempotencyKey: { type: String, trim: true, maxlength: 100, unique: true, sparse: true },
  },
  { timestamps: true }
);

paymentSchema.index({ invoice: 1, createdAt: -1 });
paymentSchema.index({ patient: 1, createdAt: -1 });
paymentSchema.index({ method: 1, receivedAt: -1 });

decimalJson(paymentSchema);

export default mongoose.model<IPaymentDocument>('Payment', paymentSchema);
