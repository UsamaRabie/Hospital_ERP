import mongoose, { Schema, Document } from 'mongoose';

export type BedStatus = 'available' | 'reserved' | 'occupied' | 'maintenance' | 'blocked' | 'inactive';
export type BedType = 'standard' | 'icu' | 'isolation' | 'pediatric' | 'maternity' | 'bariatric' | 'other';

export interface IBedDocument extends Document {
  bedNumber: string;
  room: mongoose.Types.ObjectId;
  ward: mongoose.Types.ObjectId;
  branch: mongoose.Types.ObjectId;
  bedType: BedType;
  status: BedStatus;
  active: boolean;
  currentAdmission?: mongoose.Types.ObjectId;
  maintenanceReason?: string;
  notes?: string;
  createdBy?: mongoose.Types.ObjectId;
  updatedBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const bedSchema = new Schema<IBedDocument>(
  {
    bedNumber: { type: String, required: true, trim: true, uppercase: true },
    room: { type: Schema.Types.ObjectId, ref: 'Room', required: true },
    ward: { type: Schema.Types.ObjectId, ref: 'Ward', required: true },
    branch: { type: Schema.Types.ObjectId, ref: 'Branch', required: true },
    bedType: { type: String, enum: ['standard', 'icu', 'isolation', 'pediatric', 'maternity', 'bariatric', 'other'], default: 'standard' },
    status: { type: String, enum: ['available', 'reserved', 'occupied', 'maintenance', 'blocked', 'inactive'], default: 'available' },
    active: { type: Boolean, default: true },
    currentAdmission: { type: Schema.Types.ObjectId, ref: 'InpatientAdmission' },
    maintenanceReason: { type: String, maxlength: 500 },
    notes: { type: String, maxlength: 500 },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

/* DB-level guarantee: at most ONE active admission assigned to a bed.
   currentAdmission is set on admission and cleared on discharge/cancel. */
bedSchema.index({ room: 1, bedNumber: 1 }, { unique: true });
bedSchema.index({ ward: 1, status: 1 });
bedSchema.index({ branch: 1, status: 1 });
bedSchema.index({ currentAdmission: 1 }, { unique: true, sparse: true });

export default mongoose.model<IBedDocument>('Bed', bedSchema);
