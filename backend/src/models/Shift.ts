import mongoose, { Schema, Document } from 'mongoose';

/* HH:mm in 24h — validated by regex; crossesMidnight marks shifts whose
   endTime is on the NEXT calendar day (e.g. 22:00 → 06:00). */
export interface IShiftDocument extends Document {
  code: string;
  name: string;
  nameAr?: string;
  startTime: string;
  endTime: string;
  crossesMidnight: boolean;
  gracePeriodMinutes: number;
  breakMinutes: number;
  overtimeAfterMinutes: number;
  branch?: mongoose.Types.ObjectId;
  department?: mongoose.Types.ObjectId;
  color?: string;
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

const shiftSchema = new Schema<IShiftDocument>(
  {
    code: { type: String, required: true, unique: true, trim: true, uppercase: true, maxlength: 30 },
    name: { type: String, required: true, trim: true, maxlength: 150 },
    nameAr: { type: String, trim: true, maxlength: 150 },
    startTime: { type: String, required: true, match: [TIME_RE, 'صيغة وقت البداية غير صحيحة'] },
    endTime: { type: String, required: true, match: [TIME_RE, 'صيغة وقت النهاية غير صحيحة'] },
    crossesMidnight: { type: Boolean, default: false },
    gracePeriodMinutes: { type: Number, default: 15, min: 0, max: 240 },
    breakMinutes: { type: Number, default: 0, min: 0, max: 240 },
    overtimeAfterMinutes: { type: Number, default: 0, min: 0, max: 720 },
    branch: { type: Schema.Types.ObjectId, ref: 'Branch' },
    department: { type: Schema.Types.ObjectId, ref: 'Department' },
    color: { type: String, trim: true, maxlength: 20 },
    active: { type: Boolean, default: true },
  },
  { timestamps: true }
);

shiftSchema.index({ active: 1 });
shiftSchema.index({ branch: 1, department: 1 });

export default mongoose.model<IShiftDocument>('Shift', shiftSchema);
