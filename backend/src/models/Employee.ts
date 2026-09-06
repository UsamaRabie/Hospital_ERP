import mongoose, { Schema, Document } from 'mongoose';

export type EmploymentStatus = 'active' | 'inactive' | 'suspended' | 'terminated' | 'on_leave';

export interface IEmployeeDocument extends Document {
  user?: mongoose.Types.ObjectId; // optional login account — identity is OWNED by User
  employeeCode: string; // THE employee number — EMP-YYYY-NNNNNN via atomic counter
  name: string;
  nameEn?: string;
  email?: string;
  phone?: string;
  jobPosition?: mongoose.Types.ObjectId; // canonical position ref (JobPosition)
  department?: mongoose.Types.ObjectId;
  branch?: mongoose.Types.ObjectId;
  joiningDate: Date; // hire date
  terminationDate?: Date;
  manager?: mongoose.Types.ObjectId; // supervisor employee
  employmentStatus: EmploymentStatus;
  contractType?: 'full_time' | 'part_time' | 'contract'; // legacy quick flag — contracts are canonical
  nationalId?: string;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  notes?: string;
  createdBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const employeeSchema = new Schema<IEmployeeDocument>(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', sparse: true, unique: true },
    employeeCode: { type: String, unique: true, sparse: true, trim: true, uppercase: true },
    name: {
      type: String,
      required: [true, 'اسم الموظف مطلوب'],
      trim: true,
      maxlength: [150, 'اسم الموظف يجب أن لا يتجاوز 150 حرف'],
    },
    nameEn: { type: String, trim: true },
    email: { type: String, trim: true, lowercase: true },
    phone: { type: String, trim: true },
    jobPosition: { type: Schema.Types.ObjectId, ref: 'JobPosition' },
    department: { type: Schema.Types.ObjectId, ref: 'Department' },
    branch: { type: Schema.Types.ObjectId, ref: 'Branch' },
    joiningDate: { type: Date, default: Date.now },
    terminationDate: { type: Date },
    manager: { type: Schema.Types.ObjectId, ref: 'Employee' },
    employmentStatus: {
      type: String,
      enum: ['active', 'inactive', 'suspended', 'terminated', 'on_leave'],
      default: 'active',
    },
    contractType: { type: String, enum: ['full_time', 'part_time', 'contract'], default: 'full_time' },
    nationalId: { type: String, trim: true },
    emergencyContactName: { type: String, trim: true, maxlength: 150 },
    emergencyContactPhone: { type: String, trim: true, maxlength: 30 },
    notes: { type: String, trim: true, maxlength: 1000 },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

employeeSchema.index({ name: 1 });
employeeSchema.index({ employmentStatus: 1 });
employeeSchema.index({ department: 1, employmentStatus: 1 });
employeeSchema.index({ branch: 1, employmentStatus: 1 });
employeeSchema.index({ jobPosition: 1, employmentStatus: 1 });

export default mongoose.model<IEmployeeDocument>('Employee', employeeSchema);
