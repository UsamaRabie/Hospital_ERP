import mongoose, { Schema, Document, ObjectId } from 'mongoose';

export type PeriodStatus = 'open' | 'closed';

export interface IAccountingPeriodDocument extends Document {
  year: number;
  month: number;
  startDate: Date;
  endDate: Date;
  status: PeriodStatus;
  closedAt?: Date;
  closedBy?: ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const accountingPeriodSchema = new Schema<IAccountingPeriodDocument>(
  {
    year: {
      type: Number,
      required: [true, 'السنة مطلوبة'],
      min: 2020,
      max: 2100,
    },
    month: {
      type: Number,
      required: [true, 'الشهر مطلوب'],
      min: 1,
      max: 12,
    },
    startDate: {
      type: Date,
      required: true,
    },
    endDate: {
      type: Date,
      required: true,
    },
    status: {
      type: String,
      required: true,
      enum: {
        values: ['open', 'closed'],
        message: 'حالة الفترة غير صالحة',
      },
      default: 'open',
    },
    closedAt: {
      type: Date,
    },
    closedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
    },
  },
  { timestamps: true }
);

accountingPeriodSchema.index({ year: 1, month: 1 }, { unique: true });
accountingPeriodSchema.index({ status: 1, startDate: 1 });

const AccountingPeriod = (mongoose.models.AccountingPeriod as mongoose.Model<IAccountingPeriodDocument>) || mongoose.model<IAccountingPeriodDocument>('AccountingPeriod', accountingPeriodSchema);

export default AccountingPeriod;
