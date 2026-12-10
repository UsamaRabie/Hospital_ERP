import mongoose, { Schema, Document, ObjectId } from 'mongoose';
import { decimalJson } from './plugins/decimalJson';
import { moneyField, add, toDecimal } from '../utils/money';

export type JournalStatus = 'draft' | 'posted' | 'reversed';
export type SourceType = 'invoice' | 'payment' | 'payment_reversal' | 'goods_receipt' | 'supplier_settlement' | 'insurance' | 'adjustment' | 'manual' | 'period_close' | 'cash_deposit' | 'treasury_transfer' | 'expense' | 'expense_payment' | 'cash_movement' | 'payroll';

export interface IJournalLine {
  account: ObjectId;
  debit: number;
  credit: number;
  description?: string;
  reference?: string;
  costCenter?: string;
  department?: ObjectId;
  patient?: ObjectId;
  invoice?: ObjectId;
  payment?: ObjectId;
  goodsReceipt?: ObjectId;
  insuranceClaim?: ObjectId;
}

export interface IJournalEntryDocument extends Document {
  journalNumber: string;
  entryDate: Date;
  postingDate?: Date;
  sourceType?: SourceType;
  sourceId?: ObjectId;
  eventType?: string;
  description: string;
  status: JournalStatus;
  totalDebit: number;
  totalCredit: number;
  postedAt?: Date;
  postedBy?: ObjectId;
  reversedBy?: ObjectId;
  reversalEntry?: ObjectId;
  reversalReason?: string;
  idempotencyKey?: string;
  lines: IJournalLine[];
  createdAt: Date;
  updatedAt: Date;
}

const journalLineSchema = new Schema<IJournalLine>(
  {
    account: {
      type: Schema.Types.ObjectId,
      ref: 'Account',
      required: [true, 'حساب القيد مطلوب'],
    },
    debit: moneyField({ default: 0, min: 0 }),
    credit: moneyField({ default: 0, min: 0 }),
    description: {
      type: String,
      trim: true,
      maxlength: 500,
    },
    reference: {
      type: String,
      trim: true,
      maxlength: 200,
    },
    costCenter: {
      type: String,
      trim: true,
    },
    department: {
      type: Schema.Types.ObjectId,
      ref: 'Department',
    },
    patient: {
      type: Schema.Types.ObjectId,
      ref: 'Patient',
    },
    invoice: {
      type: Schema.Types.ObjectId,
      ref: 'Invoice',
    },
    payment: {
      type: Schema.Types.ObjectId,
      ref: 'Payment',
    },
    goodsReceipt: {
      type: Schema.Types.ObjectId,
      ref: 'GoodsReceipt',
    },
    insuranceClaim: {
      type: Schema.Types.ObjectId,
      ref: 'InsuranceClaim',
    },
  },
  { _id: false }
);

const journalEntrySchema = new Schema<IJournalEntryDocument>(
  {
    journalNumber: {
      type: String,
      required: [true, 'رقم القيد مطلوب'],
      unique: true,
      trim: true,
    },
    entryDate: {
      type: Date,
      required: true,
      default: Date.now,
    },
    postingDate: {
      type: Date,
    },
    sourceType: {
      type: String,
      enum: {
        values: ['invoice', 'payment', 'payment_reversal', 'goods_receipt', 'supplier_settlement', 'insurance', 'adjustment', 'manual', 'period_close', 'cash_deposit', 'treasury_transfer', 'expense', 'expense_payment', 'cash_movement', 'payroll'],
        message: 'نوع المصدر غير صالح',
      },
    },
    sourceId: {
      type: Schema.Types.ObjectId,
    },
    eventType: {
      type: String,
      trim: true,
      maxlength: 100,
    },
    description: {
      type: String,
      required: [true, 'وصف القيد مطلوب'],
      trim: true,
      maxlength: 1000,
    },
    status: {
      type: String,
      required: true,
      enum: {
        values: ['draft', 'posted', 'reversed'],
        message: 'حالة القيد غير صالحة',
      },
      default: 'draft',
    },
    totalDebit: moneyField({ required: true, default: 0, min: 0 }),
    totalCredit: moneyField({ required: true, default: 0, min: 0 }),
    postedAt: {
      type: Date,
    },
    postedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
    },
    reversedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
    },
    reversalEntry: {
      type: Schema.Types.ObjectId,
      ref: 'JournalEntry',
    },
    reversalReason: {
      type: String,
      trim: true,
      maxlength: 1000,
    },
    idempotencyKey: {
      type: String,
      unique: true,
      sparse: true,
      maxlength: 200,
    },
    lines: {
      type: [journalLineSchema],
      required: true,
      validate: [
        {
          validator: (lines: IJournalLine[]) => lines.length >= 2,
          message: 'القيد اليومي يجب أن يحتوي على سطرين على الأقل',
        },
        {
          validator: (lines: IJournalLine[]) => lines.length <= 200,
          message: 'القيد اليومي يجب ألا يتجاوز 200 سطر',
        },
      ],
    },
  },
  { timestamps: true }
);

journalEntrySchema.index({ status: 1, postingDate: -1 });
journalEntrySchema.index({ sourceType: 1, sourceId: 1, eventType: 1 }, { unique: true, sparse: true });
journalEntrySchema.index({ entryDate: -1 });
journalEntrySchema.index({ postedBy: 1 });

/* Totals are summed in exact decimal, never in floating point: an entry that
   balances in decimal arithmetic must not fail a later equality check. */
journalEntrySchema.pre('validate', function (next) {
  let totalDebit = toDecimal(0);
  let totalCredit = toDecimal(0);
  for (const line of this.lines) {
    totalDebit = add(totalDebit, line.debit || 0);
    totalCredit = add(totalCredit, line.credit || 0);
  }
  /* set() carries the Decimal128 through; the field setter stores it exactly
     and the getter still hands callers a number. */
  this.set('totalDebit', totalDebit);
  this.set('totalCredit', totalCredit);
  next();
});

decimalJson(journalEntrySchema);

const JournalEntry =
  (mongoose.models.JournalEntry as mongoose.Model<IJournalEntryDocument>) ||
  mongoose.model<IJournalEntryDocument>('JournalEntry', journalEntrySchema);

export default JournalEntry;
