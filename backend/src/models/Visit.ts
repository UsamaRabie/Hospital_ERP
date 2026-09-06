import mongoose, { Schema, Document } from 'mongoose';

export interface IVitalSigns {
  temperature?: number; // celsius
  bloodPressureSystolic?: number;
  bloodPressureDiastolic?: number;
  heartRate?: number;
  respiratoryRate?: number;
  weight?: number; // kg
  height?: number; // cm
  oxygenSaturation?: number;
}

/* Performed clinical service — "WHAT was done", never "what it cost".
   Identity snapshots (code/name) survive later catalog edits; pricing is
   the Invoice's responsibility (Phase 4 architecture). Bounded array:
   an encounter involves a handful of services, never an unbounded log. */
export const MAX_PERFORMED_SERVICES = 30;
export const MAX_SERVICE_QUANTITY = 20;

export interface IPerformedService {
  _id?: mongoose.Types.ObjectId;
  service: mongoose.Types.ObjectId;
  serviceCode: string;
  serviceName: string;
  quantity: number;
  performedBy: mongoose.Types.ObjectId; // Doctor id (derived from session, never client input)
  performedByName?: string; // display snapshot
  performedAt: Date;
}

export type VisitStatus = 'in_progress' | 'completed' | 'cancelled';

export interface IVisitDocument extends Document {
  patient: mongoose.Types.ObjectId;
  doctor: mongoose.Types.ObjectId;
  appointment?: mongoose.Types.ObjectId;
  visitDate: Date;
  status: VisitStatus;
  chiefComplaint?: string;
  symptoms?: string[];
  diagnosis?: string;
  clinicalNotes?: string;
  treatmentPlan?: string;
  followUpDate?: Date;
  followUpInstructions?: string;
  vitals?: IVitalSigns;
  performedServices: IPerformedService[];
  prescription?: mongoose.Types.ObjectId;
  insuranceContext?: {
    policy: mongoose.Types.ObjectId;
    eligibility: mongoose.Types.ObjectId;
    coveragePercent?: number;
    copay?: number;
  };
  attachments: { url: string; name: string; type: string }[];
  completedAt?: Date;
  completedBy?: mongoose.Types.ObjectId; // User id
  createdBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const performedServiceSchema = new Schema<IPerformedService>(
  {
    /* Deliberately NO price path here — billing snapshots live on Invoice only */
    service: { type: Schema.Types.ObjectId, ref: 'Service', required: true },
    serviceCode: { type: String, required: true },
    serviceName: { type: String, required: true },
    quantity: { type: Number, min: 1, max: MAX_SERVICE_QUANTITY, default: 1 },
    performedBy: { type: Schema.Types.ObjectId, ref: 'Doctor', required: true },
    performedByName: { type: String },
    performedAt: { type: Date, default: Date.now },
  },
  { _id: true }
);

const visitSchema = new Schema<IVisitDocument>(
  {
    patient: {
      type: Schema.Types.ObjectId,
      ref: 'Patient',
      required: true,
      index: true,
    },
    doctor: {
      type: Schema.Types.ObjectId,
      ref: 'Doctor',
      required: true,
      index: true,
    },
    /* Index defined canonically at schema level below as
       { appointment: 1 } UNIQUE SPARSE — enforces one documented
       visit per appointment while allowing unlinked visits. */
    appointment: { type: Schema.Types.ObjectId, ref: 'Appointment' },
    visitDate: { type: Date, default: Date.now },
    /* Explicit server-side lifecycle: created = in_progress (doctor started
       the encounter); only completeVisit()/cancellation move it forward.
       Client-supplied status values are ignored everywhere. */
    status: {
      type: String,
      enum: ['in_progress', 'completed', 'cancelled'],
      default: 'in_progress',
      index: true,
    },
    chiefComplaint: { type: String, trim: true, maxlength: 2000 },
    symptoms: [{ type: String, trim: true, maxlength: 200 }],
    diagnosis: { type: String, trim: true, maxlength: 4000 },
    clinicalNotes: { type: String, trim: true, maxlength: 10000 },
    treatmentPlan: { type: String, trim: true, maxlength: 10000 },
    followUpDate: { type: Date },
    followUpInstructions: { type: String, trim: true, maxlength: 2000 },
    vitals: {
      temperature: { type: Number },
      bloodPressureSystolic: { type: Number },
      bloodPressureDiastolic: { type: Number },
      heartRate: { type: Number },
      respiratoryRate: { type: Number },
      weight: { type: Number },
      height: { type: Number },
      oxygenSaturation: { type: Number },
    },
    performedServices: {
      type: [performedServiceSchema],
      default: [],
      validate: {
        validator: (v: unknown[]) => v.length <= MAX_PERFORMED_SERVICES,
        message: `لا يمكن تجاوز ${MAX_PERFORMED_SERVICES} خدمة في الزيارة الواحدة`,
      },
    },
    prescription: { type: Schema.Types.ObjectId, ref: 'Prescription' },
    insuranceContext: {
      type: {
        policy: { type: Schema.Types.ObjectId, ref: 'InsurancePolicy', required: true },
        eligibility: { type: Schema.Types.ObjectId, ref: 'Eligibility', required: true },
        coveragePercent: { type: Number, min: 0, max: 100 },
        copay: { type: Number, min: 0 },
      },
      _id: false,
    },
    attachments: [
      {
        url: { type: String, required: true },
        name: { type: String, required: true },
        type: { type: String, default: 'file' },
      },
    ],
    completedAt: { type: Date },
    completedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

visitSchema.index({ patient: 1, visitDate: -1 });
visitSchema.index({ doctor: 1, visitDate: -1 });
visitSchema.index({ appointment: 1 }, { unique: true, sparse: true });

export default mongoose.model<IVisitDocument>('Visit', visitSchema);
