import mongoose, { Schema, Document } from 'mongoose';

export const DAYS_OF_WEEK = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'] as const;
export type DayOfWeek = (typeof DAYS_OF_WEEK)[number];

export interface IEmployeeScheduleDocument extends Document {
  employee: mongoose.Types.ObjectId;
  branch: mongoose.Types.ObjectId;
  shift: mongoose.Types.ObjectId;
  effectiveFrom: Date; // date-only (UTC midnight)
  effectiveTo?: Date; // open-ended when absent
  daysOfWeek: DayOfWeek[]; // working days
  timezone: string; // IANA name, e.g. Asia/Riyadh
  createdBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

/* Versioned assignment history — superseded rows keep effectiveTo so the
   timeline stays queryable and past attendance keeps its meaning. */
const employeeScheduleSchema = new Schema<IEmployeeScheduleDocument>(
  {
    employee: { type: Schema.Types.ObjectId, ref: 'Employee', required: true },
    branch: { type: Schema.Types.ObjectId, ref: 'Branch', required: true },
    shift: { type: Schema.Types.ObjectId, ref: 'Shift', required: true },
    effectiveFrom: { type: Date, required: true },
    effectiveTo: { type: Date },
    daysOfWeek: [{ type: String, enum: DAYS_OF_WEEK }],
    timezone: { type: String, default: 'Asia/Riyadh', trim: true, maxlength: 64 },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);

employeeScheduleSchema.index({ employee: 1, effectiveFrom: -1 });
employeeScheduleSchema.index({ branch: 1, effectiveFrom: -1 });

export default mongoose.model<IEmployeeScheduleDocument>('EmployeeSchedule', employeeScheduleSchema);
