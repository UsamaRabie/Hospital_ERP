import mongoose, { Schema, Document } from 'mongoose';

export type BedTransferStatus = 'requested' | 'approved' | 'completed' | 'cancelled';

export interface IBedTransferDocument extends Document {
  transferNumber: string;
  admission: mongoose.Types.ObjectId;
  patient: mongoose.Types.ObjectId;
  fromWard: mongoose.Types.ObjectId;
  fromRoom: mongoose.Types.ObjectId;
  fromBed: mongoose.Types.ObjectId;
  toWard: mongoose.Types.ObjectId;
  toRoom: mongoose.Types.ObjectId;
  toBed: mongoose.Types.ObjectId;
  reason: string;
  requestedBy?: mongoose.Types.ObjectId;
  approvedBy?: mongoose.Types.ObjectId;
  completedBy?: mongoose.Types.ObjectId;
  requestedAt: Date;
  approvedAt?: Date;
  completedAt?: Date;
  status: BedTransferStatus;
  notes?: string;
  createdAt: Date;
  updatedAt: Date;
}

const bedTransferSchema = new Schema<IBedTransferDocument>(
  {
    transferNumber: { type: String, required: true, unique: true },
    admission: { type: Schema.Types.ObjectId, ref: 'InpatientAdmission', required: true },
    patient: { type: Schema.Types.ObjectId, ref: 'Patient', required: true },
    fromWard: { type: Schema.Types.ObjectId, ref: 'Ward', required: true },
    fromRoom: { type: Schema.Types.ObjectId, ref: 'Room', required: true },
    fromBed: { type: Schema.Types.ObjectId, ref: 'Bed', required: true },
    toWard: { type: Schema.Types.ObjectId, ref: 'Ward', required: true },
    toRoom: { type: Schema.Types.ObjectId, ref: 'Room', required: true },
    toBed: { type: Schema.Types.ObjectId, ref: 'Bed', required: true },
    reason: { type: String, required: true, trim: true, maxlength: 500 },
    requestedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    approvedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    completedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    requestedAt: { type: Date, default: Date.now },
    approvedAt: { type: Date },
    completedAt: { type: Date },
    status: { type: String, enum: ['requested', 'approved', 'completed', 'cancelled'], default: 'requested' },
    notes: { type: String, maxlength: 500 },
  },
  { timestamps: true }
);

bedTransferSchema.index({ admission: 1, createdAt: 1 });
bedTransferSchema.index({ toBed: 1, status: 1 });
bedTransferSchema.index({ patient: 1, status: 1 });

export default mongoose.model<IBedTransferDocument>('BedTransfer', bedTransferSchema);
