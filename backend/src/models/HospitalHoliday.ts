import mongoose, { Schema, Document } from 'mongoose';

export interface IHospitalHolidayDocument extends Document {
  date: Date; // date-only (UTC midnight)
  name: string;
  type: 'official' | 'company';
  branch?: mongoose.Types.ObjectId; // absent = hospital-wide
  active: boolean;
  createdBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const holidaySchema = new Schema<IHospitalHolidayDocument>(
  {
    date: { type: Date, required: true },
    name: { type: String, required: true, trim: true, maxlength: 150 },
    type: { type: String, enum: ['official', 'company'], default: 'official' },
    branch: { type: Schema.Types.ObjectId, ref: 'Branch' },
    active: { type: Boolean, default: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

/* Branch-scoped uniqueness is DB-enforced; the global (branch-less) case is
   guarded in service + integrity because Mongo partial filters cannot match
   "field is null" reliably. */
holidaySchema.index(
  { date: 1, branch: 1 },
  { unique: true, partialFilterExpression: { branch: { $type: 'objectId' } } }
);
holidaySchema.index({ date: 1, active: 1 });

export default mongoose.model<IHospitalHolidayDocument>('HospitalHoliday', holidaySchema);
