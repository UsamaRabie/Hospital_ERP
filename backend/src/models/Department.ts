import mongoose, { Schema, Document } from 'mongoose';

export interface IDepartmentDocument extends Document {
  name: string;
  nameEn?: string;
  description?: string;
  branch?: mongoose.Types.ObjectId;
  head?: mongoose.Types.ObjectId; // doctor id
  icon?: string;
  order: number;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const departmentSchema = new Schema<IDepartmentDocument>(
  {
    name: {
      type: String,
      required: [true, 'اسم القسم مطلوب'],
      trim: true,
      maxlength: [150, 'اسم القسم يجب أن لا يتجاوز 150 حرف'],
    },
    nameEn: { type: String, trim: true },
    description: { type: String, trim: true, maxlength: 1000, default: '' },
    branch: { type: Schema.Types.ObjectId, ref: 'Branch' },
    head: { type: Schema.Types.ObjectId, ref: 'Doctor' },
    icon: { type: String, trim: true },
    order: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

departmentSchema.index({ isActive: 1, order: 1 });
departmentSchema.index({ branch: 1 });

export default mongoose.model<IDepartmentDocument>('Department', departmentSchema);
