import mongoose, { Schema, Document } from 'mongoose';

export type AdmissionRequestStatus = 'requested' | 'approved' | 'rejected' | 'cancelled' | 'converted';
export type AdmissionType = 'planned' | 'emergency' | 'transfer';
export type AdmissionPriority = 'routine' | 'urgent' | 'emergency';

export interface IAdmissionRequestDocument extends Document {
  requestNumber: string;
  patient: mongoose.Types.ObjectId;
  branch?: mongoose.Types.ObjectId;
  department?: mongoose.Types.ObjectId;
  requestedWard?: mongoose.Types.ObjectId;
  requestedRoomType?: string;
  requestedBedType?: string;
  admissionType: AdmissionType;
  priority: AdmissionPriority;
  reason: string;
  diagnosis?: string;
  referringDoctor?: mongoose.Types.ObjectId;
  requestedBy?: mongoose.Types.ObjectId;
  approvedBy?: mongoose.Types.ObjectId;
  approvedAt?: Date;
  rejectedBy?: mongoose.Types.ObjectId;
  rejectedAt?: Date;
  cancelledBy?: mongoose.Types.ObjectId;
  cancelledAt?: Date;
  rejectionReason?: string;
  convertedAdmission?: mongoose.Types.ObjectId;
  status: AdmissionRequestStatus;
  createdAt: Date;
  updatedAt: Date;
}

const admissionRequestSchema = new Schema<IAdmissionRequestDocument>(
  {
    requestNumber: { type: String, required: true, unique: true },
    patient: { type: Schema.Types.ObjectId, ref: 'Patient', required: true },
    branch: { type: Schema.Types.ObjectId, ref: 'Branch' },
    department: { type: Schema.Types.ObjectId, ref: 'Department' },
    requestedWard: { type: Schema.Types.ObjectId, ref: 'Ward' },
    requestedRoomType: { type: String },
    requestedBedType: { type: String },
    admissionType: { type: String, enum: ['planned', 'emergency', 'transfer'], default: 'planned' },
    priority: { type: String, enum: ['routine', 'urgent', 'emergency'], default: 'routine' },
    reason: { type: String, required: true, trim: true, maxlength: 1000 },
    diagnosis: { type: String, trim: true, maxlength: 1000 },
    referringDoctor: { type: Schema.Types.ObjectId, ref: 'Doctor' },
    requestedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    approvedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    approvedAt: { type: Date },
    rejectedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    rejectedAt: { type: Date },
    cancelledBy: { type: Schema.Types.ObjectId, ref: 'User' },
    cancelledAt: { type: Date },
    rejectionReason: { type: String, maxlength: 500 },
    convertedAdmission: { type: Schema.Types.ObjectId, ref: 'InpatientAdmission' },
    status: { type: String, enum: ['requested', 'approved', 'rejected', 'cancelled', 'converted'], default: 'requested' },
  },
  { timestamps: true }
);

admissionRequestSchema.index({ patient: 1, status: 1 });
admissionRequestSchema.index({ branch: 1, status: 1 });
admissionRequestSchema.index({ status: 1, createdAt: 1 });

export default mongoose.model<IAdmissionRequestDocument>('AdmissionRequest', admissionRequestSchema);
