import mongoose, { Schema, Document } from 'mongoose';

export type WardType =
  | 'general'
  | 'surgical'
  | 'medical'
  | 'icu'
  | 'ccu'
  | 'pediatric'
  | 'maternity'
  | 'isolation'
  | 'emergency'
  | 'other';

export interface IWardDocument extends Document {
  wardCode: string;
  name: string;
  nameAr?: string;
  branch: mongoose.Types.ObjectId;
  department?: mongoose.Types.ObjectId;
  wardType: WardType;
  floor?: number;
  genderPolicy?: 'mixed' | 'male' | 'female';
  active: boolean;
  notes?: string;
  createdBy?: mongoose.Types.ObjectId;
  updatedBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const wardSchema = new Schema<IWardDocument>(
  {
    wardCode: { type: String, required: true, trim: true, uppercase: true },
    name: { type: String, required: true, trim: true, maxlength: 150 },
    nameAr: { type: String, trim: true },
    branch: { type: Schema.Types.ObjectId, ref: 'Branch', required: true },
    department: { type: Schema.Types.ObjectId, ref: 'Department' },
    wardType: { type: String, enum: ['general', 'surgical', 'medical', 'icu', 'ccu', 'pediatric', 'maternity', 'isolation', 'emergency', 'other'], default: 'general' },
    floor: { type: Number },
    genderPolicy: { type: String, enum: ['mixed', 'male', 'female'], default: 'mixed' },
    active: { type: Boolean, default: true },
    notes: { type: String, maxlength: 500 },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

wardSchema.index({ branch: 1, wardCode: 1 }, { unique: true });
wardSchema.index({ branch: 1, active: 1 });
wardSchema.index({ department: 1 });

export default mongoose.model<IWardDocument>('Ward', wardSchema);
