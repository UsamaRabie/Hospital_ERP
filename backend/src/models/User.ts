import mongoose, { Schema, Document } from 'mongoose';
import bcrypt from 'bcryptjs';

export type UserRoleValue =
  | 'patient'
  | 'doctor'
  | 'hospital_admin'
  | 'accountant'
  | 'receptionist'
  | 'nurse'
  | 'pharmacist'
  | 'lab_technician'
  | 'radiology_technician'
  | 'inventory_manager'
  | 'procurement_officer'
  | 'insurance_officer'
  | 'cashier';

export interface IUserDocument extends Document {
  name: string;
  email: string;
  password?: string;
  role: UserRoleValue;
  googleId?: string;
  avatar?: string;
  phone?: string;
  telegramChatId?: number;
  telegramUsername?: string;
  telegramLinkedAt?: Date;
  isActive: boolean;
  isVerified: boolean;
  /* Bumped on logout / password change / password reset: every JWT carries the
     value it was issued with, so bumping it revokes all older sessions. */
  tokenVersion?: number;
  /* false only for accounts that still have to confirm their address; every
     account that existed before this field, and every seeded demo account,
     defaults to true so nothing locks out. */
  emailVerified?: boolean;
  emailVerificationTokenHash?: string;
  emailVerificationExpires?: Date;
  resetPasswordTokenHash?: string;
  resetPasswordExpires?: Date;
  failedLoginAttempts?: number;
  lockUntil?: Date;
  createdAt: Date;
  updatedAt: Date;
  comparePassword(candidatePassword: string): Promise<boolean>;
}

const userSchema = new Schema<IUserDocument>(
  {
    name: {
      type: String,
      required: [true, 'الاسم مطلوب'],
      trim: true,
      minlength: [2, 'الاسم يجب أن يكون على الأقل حرفين'],
      maxlength: [100, 'الاسم يجب أن لا يتجاوز 100 حرف'],
    },
    email: {
      type: String,
      required: [true, 'البريد الإلكتروني مطلوب'],
      unique: true,
      lowercase: true,
      trim: true,
      match: [/^\S+@\S+\.\S+$/, 'يرجى إدخال بريد إلكتروني صحيح'],
    },
    password: {
      type: String,
      minlength: [6, 'كلمة المرور يجب أن تكون على الأقل 6 أحرف'],
      select: false,
    },
    role: {
      type: String,
      enum: ['patient', 'doctor', 'hospital_admin', 'accountant', 'receptionist', 'nurse', 'pharmacist', 'lab_technician', 'radiology_technician', 'inventory_manager', 'procurement_officer', 'insurance_officer', 'cashier'],
      default: 'patient',
      index: true,
    },
    googleId: {
      type: String,
      index: true,
    },
    avatar: {
      type: String,
      default: '',
    },
    phone: {
      type: String,
      trim: true,
    },
    telegramChatId: {
      type: Number,
      unique: true,
      sparse: true,
    },
    telegramUsername: {
      type: String,
    },
    telegramLinkedAt: {
      type: Date,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    isVerified: {
      type: Boolean,
      default: false,
    },
    tokenVersion: {
      type: Number,
      default: 0,
      select: false,
    },
    emailVerified: {
      type: Boolean,
      default: true,
    },
    emailVerificationTokenHash: {
      type: String,
      select: false,
    },
    emailVerificationExpires: {
      type: Date,
      select: false,
    },
    resetPasswordTokenHash: {
      type: String,
      select: false,
    },
    resetPasswordExpires: {
      type: Date,
      select: false,
    },
    failedLoginAttempts: {
      type: Number,
      default: 0,
      select: false,
    },
    lockUntil: {
      type: Date,
      select: false,
    },
  },
  {
    timestamps: true,
  }
);

userSchema.pre('save', async function (next) {
  if (!this.isModified('password') || !this.password) return next();
  const salt = await bcrypt.genSalt(12);
  this.password = await bcrypt.hash(this.password, salt);
  next();
});

userSchema.methods.comparePassword = async function (candidatePassword: string): Promise<boolean> {
  if (!this.password) return false;
  return bcrypt.compare(candidatePassword, this.password);
};

userSchema.methods.toJSON = function () {
  const obj = this.toObject();
  delete obj.password;
  return obj;
};

/* Admin list queries: filter by role/isActive, newest first */
userSchema.index({ role: 1, createdAt: -1 });
userSchema.index({ isActive: 1, createdAt: -1 });

export default mongoose.model<IUserDocument>('User', userSchema);
