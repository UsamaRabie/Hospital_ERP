import mongoose, { Schema, Document } from 'mongoose';

export interface IJobPositionDocument extends Document {
  code: string;
  name: string;
  description?: string;
  department?: mongoose.Types.ObjectId;
  branch?: mongoose.Types.ObjectId;
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const jobPositionSchema = new Schema<IJobPositionDocument>(
  {
    code: { type: String, required: true, unique: true, trim: true, uppercase: true, maxlength: 40 },
    name: { type: String, required: true, trim: true, maxlength: 150 },
    description: { type: String, trim: true, maxlength: 500 },
    department: { type: Schema.Types.ObjectId, ref: 'Department' },
    branch: { type: Schema.Types.ObjectId, ref: 'Branch' },
    active: { type: Boolean, default: true },
  },
  { timestamps: true }
);

jobPositionSchema.index({ name: 1 });
jobPositionSchema.index({ active: 1 });

/* Soft deactivation only — positions referenced by employees/contracts must
   never be destructively deleted. */
export default mongoose.model<IJobPositionDocument>('JobPosition', jobPositionSchema);
