import mongoose, { Schema, Document } from 'mongoose';
import { DayOfWeek } from './EmployeeSchedule';

export type AttendanceStatus =
  | 'present'
  | 'late'
  | 'absent'
  | 'half_day'
  | 'leave'
  | 'holiday'
  | 'off_day'
  | 'incomplete';

export type AttendanceSource = 'manual' | 'device' | 'admin' | 'import';

export interface IShiftSnapshot {
  shiftId?: mongoose.Types.ObjectId;
  code: string;
  name: string;
  startTime: string;
  endTime: string;
  crossesMidnight: boolean;
  gracePeriodMinutes: number;
}

export interface IAttendanceRecordDocument extends Document {
  employee: mongoose.Types.ObjectId;
  branch?: mongoose.Types.ObjectId; // denormalized at write time for branch reporting
  attendanceDate: Date; // date-only (UTC midnight) — uniqueness axis
  checkInAt?: Date;
  checkOutAt?: Date;
  attendanceStatus: AttendanceStatus;
  source: AttendanceSource;
  shiftSnapshot?: IShiftSnapshot;
  scheduledDay: DayOfWeek | null; // resolved at creation for reporting
  lateMinutes: number;
  workedMinutes: number;
  notes?: string;
  approvedBy?: mongoose.Types.ObjectId;
  approvedAt?: Date;
  createdBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

/* ONE canonical record per employee/day — DB-enforced. Idempotent check-in/out
   mutate the SAME document; corrections rewrite it atomically with audit. */
const attendanceRecordSchema = new Schema<IAttendanceRecordDocument>(
  {
    employee: { type: Schema.Types.ObjectId, ref: 'Employee', required: true },
    branch: { type: Schema.Types.ObjectId, ref: 'Branch' },
    attendanceDate: { type: Date, required: true },
    checkInAt: { type: Date },
    checkOutAt: { type: Date },
    attendanceStatus: {
      type: String,
      enum: ['present', 'late', 'absent', 'half_day', 'leave', 'holiday', 'off_day', 'incomplete'],
      required: true,
    },
    source: {
      type: String,
      enum: ['manual', 'device', 'admin', 'import'],
      default: 'manual',
    },
    shiftSnapshot: {
      _id: false,
      shiftId: { type: Schema.Types.ObjectId, ref: 'Shift' },
      code: { type: String },
      name: { type: String },
      startTime: { type: String },
      endTime: { type: String },
      crossesMidnight: { type: Boolean },
      gracePeriodMinutes: { type: Number },
    },
    scheduledDay: { type: String, enum: [null, ...(['sunday','monday','tuesday','wednesday','thursday','friday','saturday'] as const)] },
    lateMinutes: { type: Number, default: 0, min: 0 },
    workedMinutes: { type: Number, default: 0, min: 0 },
    notes: { type: String, trim: true, maxlength: 500 },
    approvedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    approvedAt: { type: Date },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);

attendanceRecordSchema.index({ employee: 1, attendanceDate: -1 });
attendanceRecordSchema.index({ employee: 1, attendanceDate: 1 }, { unique: true });
attendanceRecordSchema.index({ branch: 1, attendanceDate: -1 }, { sparse: true });
attendanceRecordSchema.index({ attendanceStatus: 1, attendanceDate: -1 });
/* date-range scans (attendance report) cannot ride the employee-prefixed
   compounds; every field the report groups on lives IN the index so the
   aggregation runs covered, without per-row document fetches */
attendanceRecordSchema.index({ attendanceDate: 1, employee: 1, attendanceStatus: 1, lateMinutes: 1, workedMinutes: 1 });

export default mongoose.model<IAttendanceRecordDocument>('AttendanceRecord', attendanceRecordSchema);
