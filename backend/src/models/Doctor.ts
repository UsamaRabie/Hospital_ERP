import mongoose, { Schema, Document } from 'mongoose';

export interface IWorkingDay {
  day: string;
  isAvailable: boolean;
  startTime: string;
  endTime: string;
}

export interface IDoctorDocument extends Document {
  user: mongoose.Types.ObjectId;
  staff: mongoose.Types.ObjectId[];
  specialty: string; // legacy free-text specialty (kept for compatibility)
  specialtyRef?: mongoose.Types.ObjectId;
  department?: mongoose.Types.ObjectId;
  branch?: mongoose.Types.ObjectId;
  gender: 'male' | 'female';
  qualifications: string[];
  certifications: string[];
  experience: number;
  bio: string;
  clinicLocation: string;
  consultationFee: number;
  slotDuration: number;
  employmentStatus: 'active' | 'suspended' | 'on_leave' | 'terminated';
  isApproved: boolean; // legacy gate kept so old data still behaves
  rating: number;
  totalReviews: number;
  totalPatients: number;
  totalAppointments: number;
  totalEarnings: number;
  createdBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const doctorSchema = new Schema<IDoctorDocument>(
  {
    user: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true,
    },
    staff: [{ type: Schema.Types.ObjectId, ref: 'User', default: [] }],
    specialty: {
      type: String,
      trim: true,
      default: '',
    },
    specialtyRef: {
      type: Schema.Types.ObjectId,
      ref: 'Specialty',
      index: true,
    },
    department: {
      type: Schema.Types.ObjectId,
      ref: 'Department',
      index: true,
    },
    branch: {
      type: Schema.Types.ObjectId,
      ref: 'Branch',
      index: true,
    },
    gender: {
      type: String,
      enum: ['male', 'female'],
      default: 'male',
    },
    qualifications: [{ type: String, trim: true }],
    certifications: [{ type: String, trim: true }],
    experience: {
      type: Number,
      default: 0,
      min: [0, 'سنوات الخبرة يجب أن تكون 0 أو أكثر'],
    },
    bio: {
      type: String,
      maxlength: [2000, 'السيرة الذاتية يجب أن لا تتجاوز 2000 حرف'],
      default: '',
    },
    clinicLocation: {
      type: String,
      default: '',
    },
    consultationFee: {
      type: Number,
      default: 0,
      min: [0, 'رسوم الاستشارة يجب أن تكون 0 أو أكثر'],
    },
    slotDuration: {
      type: Number,
      default: 30,
      min: [10, 'مدة الكشف يجب أن تكون 10 دقائق على الأقل'],
      max: [120, 'مدة الكشف يجب أن لا تتجاوز 120 دقيقة'],
    },
    employmentStatus: {
      type: String,
      enum: ['active', 'suspended', 'on_leave', 'terminated'],
      default: 'active',
    },
    isApproved: {
      type: Boolean,
      default: false,
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
    },
    rating: {
      type: Number,
      default: 0,
      min: 0,
      max: 5,
    },
    totalReviews: { type: Number, default: 0 },
    totalPatients: { type: Number, default: 0 },
    totalAppointments: { type: Number, default: 0 },
    totalEarnings: { type: Number, default: 0 },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

doctorSchema.virtual('reviews', {
  ref: 'Review',
  localField: '_id',
  foreignField: 'doctor',
});

doctorSchema.set('toObject', { virtuals: true });
doctorSchema.set('toJSON', { virtuals: true });

doctorSchema.index({ specialty: 1, 'clinicLocation': 1 });
doctorSchema.index({ rating: -1 });
doctorSchema.index({ consultationFee: 1 });
doctorSchema.index({ department: 1, specialtyRef: 1, branch: 1 });

export default mongoose.model<IDoctorDocument>('Doctor', doctorSchema);
