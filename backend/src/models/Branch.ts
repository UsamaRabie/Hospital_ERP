import mongoose, { Schema, Document } from 'mongoose';

export interface IBranchDocument extends Document {
  name: string;
  nameEn?: string;
  code?: string;
  phone?: string;
  address?: string;
  city?: string;
  isMain: boolean;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const branchSchema = new Schema<IBranchDocument>(
  {
    name: {
      type: String,
      required: [true, 'اسم الفرع مطلوب'],
      trim: true,
      maxlength: [150, 'اسم الفرع يجب أن لا يتجاوز 150 حرف'],
    },
    nameEn: { type: String, trim: true },
    code: { type: String, trim: true, uppercase: true },
    phone: { type: String, trim: true },
    address: { type: String, trim: true, maxlength: 500 },
    city: { type: String, trim: true },
    isMain: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

branchSchema.index({ isActive: 1 });

export default mongoose.model<IBranchDocument>('Branch', branchSchema);
