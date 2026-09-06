import mongoose, { Schema, Document } from 'mongoose';

export interface IWorkingPeriod {
  start: string; // "HH:mm"
  end: string;   // "HH:mm"
}

export interface IBreakPeriod extends IWorkingPeriod {
  label?: string;
}

export interface IScheduleDay {
  day: string; // sunday..saturday
  isWorking: boolean;
  periods: IWorkingPeriod[];
  breaks: IBreakPeriod[];
}

export interface IDoctorScheduleDocument extends Document {
  doctor: mongoose.Types.ObjectId;
  days: IScheduleDay[];
  slotDuration: number; // minutes
  isActive: boolean;
  createdBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const periodSchema = new Schema<IWorkingPeriod>(
  {
    start: { type: String, required: true, match: [/^([01]\d|2[0-3]):[0-5]\d$/, 'صيغة الوقت يجب أن تكون HH:mm'] },
    end: { type: String, required: true, match: [/^([01]\d|2[0-3]):[0-5]\d$/, 'صيغة الوقت يجب أن تكون HH:mm'] },
  },
  { _id: false }
);

const breakSchema = new Schema<IBreakPeriod>(
  {
    start: { type: String, required: true, match: [/^([01]\d|2[0-3]):[0-5]\d$/, 'صيغة الوقت يجب أن تكون HH:mm'] },
    end: { type: String, required: true, match: [/^([01]\d|2[0-3]):[0-5]\d$/, 'صيغة الوقت يجب أن تكون HH:mm'] },
    label: { type: String, trim: true, maxlength: 100 },
  },
  { _id: false }
);

const scheduleDaySchema = new Schema<IScheduleDay>(
  {
    day: {
      type: String,
      required: true,
      enum: ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'],
    },
    isWorking: { type: Boolean, default: false },
    periods: { type: [periodSchema], default: [] },
    breaks: { type: [breakSchema], default: [] },
  },
  { _id: false }
);

const doctorScheduleSchema = new Schema<IDoctorScheduleDocument>(
  {
    doctor: {
      type: Schema.Types.ObjectId,
      ref: 'Doctor',
      required: true,
      unique: true,
    },
    days: {
      type: [scheduleDaySchema],
      default: () =>
        ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'].map((day) => ({
          day,
          isWorking: false,
          periods: [],
          breaks: [],
        })),
      validate: {
        validator: (days: IScheduleDay[]) => days.length === 7,
        message: 'يجب تحديد الجدول لسبعة أيام',
      },
    },
    slotDuration: {
      type: Number,
      default: 30,
      min: [5, 'مدة الكشف يجب أن تكون 5 دقائق على الأقل'],
      max: [240, 'مدة الكشف يجب أن لا تتجاوز 240 دقيقة'],
    },
    isActive: { type: Boolean, default: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  {
    timestamps: true,
  }
);

doctorScheduleSchema.pre('validate', function (next) {
  if (!this.days || this.days.length === 0) {
    this.days = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'].map((day) => ({
      day,
      isWorking: false,
      periods: [],
      breaks: [],
    })) as any;
  }
  next();
});

export default mongoose.model<IDoctorScheduleDocument>('DoctorSchedule', doctorScheduleSchema);
