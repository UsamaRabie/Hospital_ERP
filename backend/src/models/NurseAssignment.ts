import mongoose, { Schema, Document } from 'mongoose';

export type NurseAssignmentStatus = 'active' | 'ended';

export interface INurseAssignmentDocument extends Document {
  admission: mongoose.Types.ObjectId;
  patient: mongoose.Types.ObjectId;
  employee: mongoose.Types.ObjectId;
  role: 'primary_nurse' | 'assigned_nurse';
  shift?: string;
  startAt: Date;
  endAt?: Date;
  status: NurseAssignmentStatus;
  assignedBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const nurseAssignmentSchema = new Schema<INurseAssignmentDocument>(
  {
    admission: { type: Schema.Types.ObjectId, ref: 'InpatientAdmission', required: true },
    patient: { type: Schema.Types.ObjectId, ref: 'Patient', required: true },
    employee: { type: Schema.Types.ObjectId, ref: 'Employee', required: true },
    role: { type: String, enum: ['primary_nurse', 'assigned_nurse'], default: 'assigned_nurse' },
    shift: { type: String, maxlength: 60 },
    startAt: { type: Date, default: Date.now },
    endAt: { type: Date },
    status: { type: String, enum: ['active', 'ended'], default: 'active' },
    assignedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

nurseAssignmentSchema.index({ admission: 1, status: 1 });
nurseAssignmentSchema.index({ employee: 1, status: 1 });

export default mongoose.model<INurseAssignmentDocument>('NurseAssignment', nurseAssignmentSchema);
