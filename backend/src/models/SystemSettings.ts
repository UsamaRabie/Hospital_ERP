import mongoose, { Schema, Document } from 'mongoose';

export interface ISystemSettings extends Document {
  whatsappNumber: string;
  whatsappBusinessId?: string;
  whatsappToken?: string;
  updatedBy?: mongoose.Types.ObjectId;
  updatedAt: Date;
}

const systemSettingsSchema = new Schema<ISystemSettings>({
  /* Empty until an operator configures it: required:true here made the
     admin settings bootstrap fail with a validation error (500). */
  whatsappNumber: {
    type: String,
    default: '',
    trim: true,
  },
  whatsappBusinessId: { type: String },
  whatsappToken: { type: String },
  updatedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  updatedAt: { type: Date, default: Date.now },
});

export default mongoose.model<ISystemSettings>('SystemSettings', systemSettingsSchema);
