import mongoose, { Schema, Document } from 'mongoose';
import { decimalJson } from './plugins/decimalJson';
import { moneyField } from '../utils/money';
import type { IServiceItem } from './Service';

export type InvoiceStatus = 'draft' | 'issued' | 'partially_paid' | 'paid' | 'cancelled';
export type InvoicePaymentStatus = 'unpaid' | 'partial' | 'paid';

export interface IInvoiceItem extends IServiceItem {
  _id: mongoose.Types.ObjectId;
}

export interface IInvoiceDocument extends Document {
  invoiceNumber: string;
  patient: mongoose.Types.ObjectId;
  appointment?: mongoose.Types.ObjectId;
  visit?: mongoose.Types.ObjectId;
  diagnosticOrder?: mongoose.Types.ObjectId;
  items: IInvoiceItem[];
  subtotal: number;
  discount: number;
  tax: number;
  total: number;
  amountPaid: number;
  balance: number;
  insuranceClaim?: mongoose.Types.ObjectId;
  insuranceCoveredAmount?: number;
  patientResponsibility?: number;
  status: InvoiceStatus;
  paymentStatus: InvoicePaymentStatus;
  notes?: string;
  issuedAt?: Date;
  dueDate?: Date;
  cancelledAt?: Date;
  cancelReason?: string;
  currency: string;
  createdBy?: mongoose.Types.ObjectId;
  updatedBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

/* Lifecycle (enforced in services/invoiceService — never mutated freely):
     draft → issued
     issued → partially_paid | paid      (payment recording only)
     partially_paid → paid               (payment recording only)
     issued → cancelled
   Paid/cancelled invoices are financially immutable.
   Draft invoices may be edited or deleted by their creator role. */
const INVOICE_STATUSES: InvoiceStatus[] = ['draft', 'issued', 'partially_paid', 'paid', 'cancelled'];

const itemSubSchema = new Schema<IServiceItem>(
  {
    service: { type: Schema.Types.ObjectId, ref: 'Service', required: true },
    /* Historical snapshot — changing the Service catalog must never alter old invoices */
    serviceCode: { type: String, required: true },
    serviceName: { type: String, required: true },
    quantity: { type: Number, required: true, min: 1, max: 1000 },
    unitPrice: moneyField({ required: true, min: 0 }),
    discount: moneyField({ default: 0, min: 0 }),
    tax: moneyField({ default: 0, min: 0 }),
    total: moneyField({ required: true, min: 0 }),
  },
  { _id: true }
);

const invoiceSchema = new Schema<IInvoiceDocument>(
  {
    /* Required at ISSUE time — drafts carry '' until the counter assigns INV-YYYY-NNNNNN.
     Unique index (from Phase 3 conventions) is the real integrity guard. */
  invoiceNumber: { type: String, unique: true, sparse: true },

    patient: { type: Schema.Types.ObjectId, ref: 'Patient', required: true, index: true },

    /* Walk-in invoices carry neither — both optional by design.
       Lookup + uniqueness handled by the partial indexes below. */
    appointment: { type: Schema.Types.ObjectId, ref: 'Appointment' },
    visit: { type: Schema.Types.ObjectId, ref: 'Visit' },
    /* Phase 7 billing bridge — one ACTIVE invoice per diagnostic order
       (enforced by the partial index below, same pattern as visit). */
    diagnosticOrder: { type: Schema.Types.ObjectId, ref: 'DiagnosticOrder' },

    items: {
      type: [itemSubSchema],
      validate: [(v: unknown[]) => v.length > 0 && v.length <= 100, 'الفاتورة تحتاج بنداً واحداً على الأقل'],
    },

    /* All monetary values are computed server-side from catalog prices */
    subtotal: moneyField({ required: true, min: 0 }),
    discount: moneyField({ default: 0, min: 0 }),
    tax: moneyField({ default: 0, min: 0 }),
    total: moneyField({ required: true, min: 0 }),
    amountPaid: moneyField({ default: 0, min: 0 }),
    balance: moneyField({ default: 0, min: 0 }),
    insuranceClaim: { type: Schema.Types.ObjectId, ref: 'InsuranceClaim' },
    insuranceCoveredAmount: moneyField({ default: 0, min: 0 }),
    patientResponsibility: moneyField({ default: 0, min: 0 }),

    status: { type: String, enum: INVOICE_STATUSES, default: 'draft', index: true },
    paymentStatus: {
      type: String,
      enum: ['unpaid', 'partial', 'paid'],
      default: 'unpaid',
      index: true,
    },

    notes: { type: String, trim: true, maxlength: 2000 },
    issuedAt: { type: Date },
    dueDate: { type: Date },
    cancelledAt: { type: Date },
    cancelReason: { type: String, trim: true, maxlength: 500 },
    currency: { type: String, enum: ['EGP', 'SAR', 'USD'], default: 'SAR' },

    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

/* Query patterns per phase spec §18 */
invoiceSchema.index({ patient: 1, createdAt: -1 });
invoiceSchema.index({ status: 1, createdAt: -1 });
invoiceSchema.index({ paymentStatus: 1, createdAt: -1 });

/* One ACTIVE bill per clinical encounter / appointment.
   Partial indexes replace sparse (cannot be mixed): only non-cancelled docs
   WITH the reference participate in the unique index, so walk-in invoices
   (no visit/appointment) are unaffected and cancelled invoices free the
   reference for a corrected re-bill. ($eq:null matches missing-or-null;
   MongoDB forbids $exists:false inside partialFilterExpression.) */
invoiceSchema.index(
  { visit: 1 },
  {
    unique: true,
    partialFilterExpression: { visit: { $type: 'objectId' }, cancelledAt: { $eq: null } },
  }
);
invoiceSchema.index(
  { appointment: 1 },
  {
    unique: true,
    partialFilterExpression: { appointment: { $type: 'objectId' }, cancelledAt: { $eq: null } },
  }
);
invoiceSchema.index(
  { diagnosticOrder: 1 },
  {
    unique: true,
    partialFilterExpression: { diagnosticOrder: { $type: 'objectId' }, cancelledAt: { $eq: null } },
  }
);

decimalJson(invoiceSchema);

export default mongoose.model<IInvoiceDocument>('Invoice', invoiceSchema);
