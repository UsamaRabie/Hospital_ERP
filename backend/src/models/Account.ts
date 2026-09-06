import mongoose, { Schema, Document, ObjectId } from 'mongoose';

export type AccountType = 'asset' | 'liability' | 'equity' | 'revenue' | 'expense';

export interface IAccountDocument extends Document {
  code: string;
  name: string;
  nameAr: string;
  type: AccountType;
  parent?: ObjectId;
  level: number;
  normalBalance: 'debit' | 'credit';
  isActive: boolean;
  isSystemAccount: boolean;
  description?: string;
  createdAt: Date;
  updatedAt: Date;
}

const accountSchema = new Schema<IAccountDocument>(
  {
    code: {
      type: String,
      required: [true, 'رمز الحساب مطلوب'],
      unique: true,
      trim: true,
      match: [/^\d{3,6}$/, 'رمز الحساب يجب أن يكون أرقام فقط (3-6 خانات)'],
    },
    name: {
      type: String,
      required: [true, 'اسم الحساب بالإنجليزية مطلوب'],
      trim: true,
      maxlength: 200,
    },
    nameAr: {
      type: String,
      required: [true, 'اسم الحساب بالعربية مطلوب'],
      trim: true,
      maxlength: 200,
    },
    type: {
      type: String,
      required: true,
      enum: {
        values: ['asset', 'liability', 'equity', 'revenue', 'expense'],
        message: 'نوع الحساب غير صالح',
      },
    },
    parent: {
      type: Schema.Types.ObjectId,
      ref: 'Account',
    },
    level: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
      max: 5,
    },
    normalBalance: {
      type: String,
      required: true,
      enum: {
        values: ['debit', 'credit'],
        message: 'نوع الرصيد الطبيعي غير صالح',
      },
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    isSystemAccount: {
      type: Boolean,
      default: false,
    },
    description: {
      type: String,
      trim: true,
      maxlength: 500,
    },
  },
  { timestamps: true }
);

accountSchema.index({ parent: 1, code: 1 });
accountSchema.index({ type: 1, isActive: 1 });
accountSchema.index({ name: 'text', nameAr: 'text' });

const Account = (mongoose.models.Account as mongoose.Model<IAccountDocument>) || mongoose.model<IAccountDocument>('Account', accountSchema);

export default Account;
