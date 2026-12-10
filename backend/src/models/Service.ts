import mongoose, { Schema, Document } from 'mongoose';
import { moneyField } from '../utils/money';

export type ServiceCategory = 'consultation' | 'lab' | 'imaging' | 'procedure' | 'other';

export interface IServiceItem {
  service: mongoose.Types.ObjectId;
  serviceCode: string;
  serviceName: string;
  quantity: number;
  unitPrice: number;
  discount: number;
  tax: number;
  total: number;
}

export interface IServiceDocument extends Document {
  code: string;
  name: string;
  description?: string;
  category: ServiceCategory;
  department?: mongoose.Types.ObjectId;
  defaultPrice: number;
  currency: string;
  active: boolean;
  createdBy?: mongoose.Types.ObjectId;
  updatedBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const CURRENCIES = ['EGP', 'SAR', 'USD'] as const;

const serviceSchema = new Schema<IServiceDocument>(
  {
    /* Canonical billing code — unique, uppercase (e.g. CONSULTATION, LAB_CBC) */
    code: {
      type: String,
      required: [true, 'كود الخدمة مطلوب'],
      unique: true,
      trim: true,
      uppercase: true,
      maxlength: 40,
      match: [/^[A-Z0-9_-]+$/, 'كود الخدمة يقبل الحروف اللاتينية والأرقام و - و _ فقط'],
    },
    name: {
      type: String,
      required: [true, 'اسم الخدمة مطلوب'],
      trim: true,
      maxlength: 200,
    },
    description: { type: String, trim: true, maxlength: 1000 },

    category: {
      type: String,
      enum: ['consultation', 'lab', 'imaging', 'procedure', 'other'],
      default: 'other',
      index: true,
    },

    department: { type: Schema.Types.ObjectId, ref: 'Department' },

    defaultPrice: moneyField({ required: true, requiredMessage: 'السعر الافتراضي مطلوب', min: 0, minMessage: 'السعر لا يمكن أن يكون سالباً' }),

    currency: { type: String, enum: [...CURRENCIES], default: 'SAR' },

    /* Services are deactivated, never deleted while referenced by invoices */
    active: { type: Boolean, default: true, index: true },

    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

serviceSchema.index({ name: 1 });

export default mongoose.model<IServiceDocument>('Service', serviceSchema);
