import mongoose, { Schema, Document } from 'mongoose';

export type ScheduleExceptionType = 'leave' | 'vacation' | 'disabled_date' | 'temp_schedule';

export interface ITempPeriod {
  start: string;
  end: string;
}

export interface IScheduleExceptionDocument extends Document {
  doctor: mongoose.Types.ObjectId;
  type: ScheduleExceptionType;
  startDate: Date; // inclusive (date-only)
  endDate: Date; // inclusive (date-only)
  isAllDay: boolean;
  periods?: ITempPeriod[]; // for temp_schedule
  reason?: string;
  createdBy: mongoose.Types.ObjectId;
  resolvedAppointments?: mongoose.Types.ObjectId[]; // appointments reception handled after leave
  createdAt: Date;
  updatedAt: Date;
}

const scheduleExceptionSchema = new Schema<IScheduleExceptionDocument>(
  {
    doctor: {
      type: Schema.Types.ObjectId,
      ref: 'Doctor',
      required: [true, 'الطبيب مطلوب'],
      index: true,
    },
    type: {
      type: String,
      enum: ['leave', 'vacation', 'disabled_date', 'temp_schedule'],
      required: true,
    },
    startDate: { type: Date, required: [true, 'تاريخ البداية مطلوب'] },
    endDate: { type: Date, required: [true, 'تاريخ النهاية مطلوب'] },
    isAllDay: { type: Boolean, default: true },
    periods: [
      {
        start: { type: String, match: [/^([01]\d|2[0-3]):[0-5]\d$/, 'صيغة الوقت يجب أن تكون HH:mm'] },
        end: { type: String, match: [/^([01]\d|2[0-3]):[0-5]\d$/, 'صيغة الوقت يجب أن تكون HH:mm'] },
      },
    ],
    reason: { type: String, trim: true, maxlength: 500 },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    resolvedAppointments: [{ type: Schema.Types.ObjectId, ref: 'Appointment' }],
  },
  {
    timestamps: true,
  }
);

scheduleExceptionSchema.index({ doctor: 1, startDate: 1, endDate: 1 });

export default mongoose.model<IScheduleExceptionDocument>('ScheduleException', scheduleExceptionSchema);
