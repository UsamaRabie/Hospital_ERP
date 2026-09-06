import mongoose, { Schema, Document } from 'mongoose';

export interface ISpecialtyDocument extends Document {
  name: string;
  nameEn?: string;
  description?: string;
  department?: mongoose.Types.ObjectId;
  doctorsCount: number;
  isActive: boolean;
  order: number;
  createdAt: Date;
  updatedAt: Date;
}

const specialtySchema = new Schema<ISpecialtyDocument>(
  {
    name: {
      type: String,
      required: [true, 'اسم التخصص مطلوب'],
      trim: true,
      maxlength: [150, 'اسم التخصص يجب أن لا يتجاوز 150 حرف'],
    },
    nameEn: { type: String, trim: true },
    description: { type: String, trim: true, maxlength: 1000, default: '' },
    department: {
      type: Schema.Types.ObjectId,
      ref: 'Department',
      index: true,
    },
    doctorsCount: { type: Number, default: 0, min: 0 },
    order: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

specialtySchema.index({ department: 1, isActive: 1 });
specialtySchema.index({ name: 1 });

export default mongoose.model<ISpecialtyDocument>('Specialty', specialtySchema);
