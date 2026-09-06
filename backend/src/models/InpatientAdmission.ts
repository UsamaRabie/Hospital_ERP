import mongoose, { Schema, Document } from 'mongoose';

export type InpatientAdmissionStatus =
  | 'admitted'
  | 'on_leave'
  | 'transferred'
  | 'ready_for_discharge'
  | 'discharged'
  | 'cancelled';

export type AdmissionType = 'planned' | 'emergency' | 'transfer';
export type AdmissionPriority = 'routine' | 'urgent' | 'emergency';
export type DischargeDisposition =
  | 'home'
  | 'transfer_to_hospital'
  | 'transfer_to_icu'
  | 'against_medical_advice'
  | 'deceased'
  | 'other';

export interface IInpatientAdmissionDocument extends Document {
  admissionNumber: string;
  patient: mongoose.Types.ObjectId;
  branch: mongoose.Types.ObjectId;
  ward: mongoose.Types.ObjectId;
  room: mongoose.Types.ObjectId;
  bed: mongoose.Types.ObjectId;
  admissionRequest?: mongoose.Types.ObjectId;
  admissionType: AdmissionType;
  priority: AdmissionPriority;
  admittedAt: Date;
  expectedDischargeDate?: Date;
  actualDischargeDate?: Date;
  admittingDoctor?: mongoose.Types.ObjectId;
  attendingDoctor?: mongoose.Types.ObjectId;
  consultingDoctors?: mongoose.Types.ObjectId[];
  primaryDiagnosis?: string;
  secondaryDiagnoses?: string[];
  admissionReason: string;
  status: InpatientAdmissionStatus;
  insuranceCompany?: mongoose.Types.ObjectId;
  insurancePolicy?: mongoose.Types.ObjectId;
  insuranceAuthorization?: string;
  financialClass?: string;
  dischargeDisposition?: DischargeDisposition;
  dischargeSummary?: mongoose.Types.ObjectId;
  activeFlag: boolean;
  lengthOfStayDays?: number;
  createdBy?: mongoose.Types.ObjectId;
  updatedBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const admissionSchema = new Schema<IInpatientAdmissionDocument>(
  {
    admissionNumber: { type: String, required: true, unique: true },
    patient: { type: Schema.Types.ObjectId, ref: 'Patient', required: true },
    branch: { type: Schema.Types.ObjectId, ref: 'Branch', required: true },
    ward: { type: Schema.Types.ObjectId, ref: 'Ward', required: true },
    room: { type: Schema.Types.ObjectId, ref: 'Room', required: true },
    bed: { type: Schema.Types.ObjectId, ref: 'Bed', required: true },
    admissionRequest: { type: Schema.Types.ObjectId, ref: 'AdmissionRequest' },
    admissionType: { type: String, enum: ['planned', 'emergency', 'transfer'], default: 'planned' },
    priority: { type: String, enum: ['routine', 'urgent', 'emergency'], default: 'routine' },
    admittedAt: { type: Date, default: Date.now },
    expectedDischargeDate: { type: Date },
    actualDischargeDate: { type: Date },
    admittingDoctor: { type: Schema.Types.ObjectId, ref: 'Doctor' },
    attendingDoctor: { type: Schema.Types.ObjectId, ref: 'Doctor' },
    consultingDoctors: [{ type: Schema.Types.ObjectId, ref: 'Doctor' }],
    primaryDiagnosis: { type: String, trim: true, maxlength: 1000 },
    secondaryDiagnoses: [{ type: String, trim: true, maxlength: 500 }],
    admissionReason: { type: String, required: true, trim: true, maxlength: 1000 },
    status: { type: String, enum: ['admitted', 'on_leave', 'transferred', 'ready_for_discharge', 'discharged', 'cancelled'], default: 'admitted' },
    insuranceCompany: { type: Schema.Types.ObjectId, ref: 'InsuranceCompany' },
    insurancePolicy: { type: Schema.Types.ObjectId, ref: 'InsurancePolicy' },
    insuranceAuthorization: { type: String, trim: true, maxlength: 100 },
    financialClass: { type: String, trim: true, maxlength: 60 },
    dischargeDisposition: { type: String, enum: ['home', 'transfer_to_hospital', 'transfer_to_icu', 'against_medical_advice', 'deceased', 'other'] },
    dischargeSummary: { type: Schema.Types.ObjectId, ref: 'DischargeSummary' },
    activeFlag: { type: Boolean, default: false },
    lengthOfStayDays: { type: Number },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

/* DB-level guarantees, enforced atomically by partial unique indexes.
   activeFlag is true ONLY while the admission is active (admitted /
   on_leave / transferred / ready_for_discharge). It is cleared to false
   on discharge/cancel. Because { activeFlag: true } is the partial filter,
   at most ONE active admission per (bed) and per (patient) can exist even
   under concurrent requests — the second insert fails with duplicate key
   (11000) and rolls back safely. */
admissionSchema.index({ bed: 1, activeFlag: 1 }, { unique: true, partialFilterExpression: { activeFlag: true } });
admissionSchema.index({ patient: 1, activeFlag: 1 }, { unique: true, partialFilterExpression: { activeFlag: true } });

admissionSchema.index({ branch: 1, status: 1 });
admissionSchema.index({ ward: 1, status: 1 });
admissionSchema.index({ patient: 1, status: 1 });
admissionSchema.index({ attendingDoctor: 1, status: 1 });
admissionSchema.index({ admittedAt: 1 });
admissionSchema.index({ status: 1, actualDischargeDate: 1 });

export default mongoose.model<IInpatientAdmissionDocument>('InpatientAdmission', admissionSchema);
