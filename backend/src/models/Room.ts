import mongoose, { Schema, Document } from 'mongoose';

export type RoomStatus = 'available' | 'occupied' | 'maintenance' | 'blocked' | 'inactive';
export type RoomType =
  | 'private'
  | 'semi_private'
  | 'double'
  | 'multiple'
  | 'icu'
  | 'isolation'
  | 'suite'
  | 'other';

export interface IRoomDocument extends Document {
  roomNumber: string;
  name?: string;
  ward: mongoose.Types.ObjectId;
  branch: mongoose.Types.ObjectId;
  floor?: number;
  roomType: RoomType;
  capacity: number;
  genderPolicy?: 'mixed' | 'male' | 'female';
  status: RoomStatus;
  active: boolean;
  notes?: string;
  createdBy?: mongoose.Types.ObjectId;
  updatedBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const roomSchema = new Schema<IRoomDocument>(
  {
    roomNumber: { type: String, required: true, trim: true, uppercase: true },
    name: { type: String, trim: true, maxlength: 150 },
    ward: { type: Schema.Types.ObjectId, ref: 'Ward', required: true },
    branch: { type: Schema.Types.ObjectId, ref: 'Branch', required: true },
    floor: { type: Number },
    roomType: { type: String, enum: ['private', 'semi_private', 'double', 'multiple', 'icu', 'isolation', 'suite', 'other'], default: 'multiple' },
    capacity: { type: Number, required: true, min: 1, max: 200 },
    genderPolicy: { type: String, enum: ['mixed', 'male', 'female'], default: 'mixed' },
    status: { type: String, enum: ['available', 'occupied', 'maintenance', 'blocked', 'inactive'], default: 'available' },
    active: { type: Boolean, default: true },
    notes: { type: String, maxlength: 500 },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

roomSchema.index({ ward: 1, roomNumber: 1 }, { unique: true });
roomSchema.index({ branch: 1, status: 1 });
roomSchema.index({ branch: 1, active: 1 });

export default mongoose.model<IRoomDocument>('Room', roomSchema);
