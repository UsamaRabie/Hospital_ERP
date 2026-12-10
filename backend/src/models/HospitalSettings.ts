import mongoose, { Schema, Document } from 'mongoose';
import { HOSPITAL_NAME_AR } from '../config/branding';

export interface IHospitalWorkingHours {
  day: string; // sunday..saturday
  isWorking: boolean;
  open: string; // "HH:mm"
  close: string; // "HH:mm"
}

export interface IHospitalSettingsDocument extends Document {
  name: string;
  nameEn?: string;
  logo?: string;
  phone?: string;
  phoneSecondary?: string;
  email?: string;
  website?: string;
  address?: string;
  city?: string;
  country?: string;
  taxNumber?: string;
  workingHours: IHospitalWorkingHours[];
  defaultSlotDuration: number;
  bookingLeadTimeMinutes: number; // min time before slot that booking is allowed
  cancellationWindowHours: number; // patient cancellation allowed until X hours before
  rescheduleWindowHours: number;
  timezone: string;
  currency: string;
  notificationSettings: {
    telegramEnabled: boolean;
    emailEnabled: boolean;
    smsEnabled: boolean;
    reminder24h: boolean;
    reminder2h: boolean;
  };
  publicInfo: {
    about?: string;
    mission?: string;
    vision?: string;
  };
  updatedBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const DAY_NAMES = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

const hospitalSettingsSchema = new Schema<IHospitalSettingsDocument>(
  {
    name: { type: String, default: HOSPITAL_NAME_AR, trim: true },
    nameEn: { type: String, default: 'Dr. Zone Hospital', trim: true },
    logo: { type: String },
    phone: { type: String, trim: true },
    phoneSecondary: { type: String, trim: true },
    email: { type: String, trim: true, lowercase: true },
    website: { type: String, trim: true },
    address: { type: String, trim: true },
    city: { type: String, trim: true },
    country: { type: String, default: 'السعودية', trim: true },
    taxNumber: { type: String, trim: true },
    workingHours: {
      type: [
        {
          day: { type: String, enum: DAY_NAMES, required: true },
          isWorking: { type: Boolean, default: false },
          open: { type: String, default: '08:00' },
          close: { type: String, default: '22:00' },
        },
      ],
      default: () =>
        DAY_NAMES.map((day) => ({
          day,
          isWorking: !['friday'].includes(day),
          open: '08:00',
          close: '22:00',
        })),
    },
    defaultSlotDuration: { type: Number, default: 30, min: 5, max: 240 },
    bookingLeadTimeMinutes: { type: Number, default: 60, min: 0 },
    cancellationWindowHours: { type: Number, default: 24, min: 0 },
    rescheduleWindowHours: { type: Number, default: 12, min: 0 },
    timezone: { type: String, default: 'Asia/Riyadh' },
    currency: { type: String, default: 'SAR' },
    notificationSettings: {
      telegramEnabled: { type: Boolean, default: true },
      emailEnabled: { type: Boolean, default: true },
      smsEnabled: { type: Boolean, default: false },
      reminder24h: { type: Boolean, default: true },
      reminder2h: { type: Boolean, default: true },
    },
    publicInfo: {
      about: { type: String, maxlength: 5000 },
      mission: { type: String, maxlength: 2000 },
      vision: { type: String, maxlength: 2000 },
    },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

hospitalSettingsSchema.statics.getSingleton = async function () {
  let settings = await this.findOne();
  if (!settings) {
    settings = await this.create({});
  }
  return settings;
};

export default mongoose.model<IHospitalSettingsDocument, { getSingleton(): Promise<IHospitalSettingsDocument> }>(
  'HospitalSettings',
  hospitalSettingsSchema
);
