import mongoose, { Schema, Document } from 'mongoose';

/* ============================================================
   DiagnosticOrder — unified Laboratory & Radiology order.
   One operational lifecycle for both domains (§1/§2 of Phase 7):
     ordered → accepted → in_progress → completed
   with an explicit cancelled branch. The RESULT/REPORT lifecycle
   (draft/final/amended) lives on DiagnosticResult, never here.
   PERFORMED is a distinct timestamped step — ordering ≠ performing
   ≠ billing (billing bridges through the Invoice domain only).
   ============================================================ */

export type DiagnosticDomain = 'lab' | 'radiology';
export type DiagnosticPriority = 'routine' | 'urgent' | 'stat';
export type DiagnosticOrderStatus = 'ordered' | 'accepted' | 'in_progress' | 'completed' | 'cancelled';

export const DIAGNOSTIC_DOMAINS: DiagnosticDomain[] = ['lab', 'radiology'];
export const DIAGNOSTIC_PRIORITIES: DiagnosticPriority[] = ['routine', 'urgent', 'stat'];
export const DIAGNOSTIC_ORDER_STATUSES: DiagnosticOrderStatus[] = [
  'ordered',
  'accepted',
  'in_progress',
  'completed',
  'cancelled',
];

/** Statuses from which the order can still be cancelled */
export const CANCELLABLE_ORDER_STATUSES: DiagnosticOrderStatus[] = ['ordered', 'accepted', 'in_progress'];

export interface IDiagnosticOrderItem {
  service: mongoose.Types.ObjectId;
  serviceCode: string;
  serviceName: string;
  /* Radiology-specific examination detail (body part / view) */
  bodyPart?: string;
}

export interface IDiagnosticOrderSpecimen {
  type: string;
  accessionNumber: string;
  collectedAt: Date;
  collectedBy: mongoose.Types.ObjectId;
  collectedByName?: string;
  notes?: string;
}

export interface IDiagnosticOrderDocument extends Document {
  domain: DiagnosticDomain;
  orderNumber: string;
  patient: mongoose.Types.ObjectId;
  visit?: mongoose.Types.ObjectId;
  appointment?: mongoose.Types.ObjectId;
  orderingDoctor: mongoose.Types.ObjectId; // Doctor profile ref
  department?: mongoose.Types.ObjectId;
  priority: DiagnosticPriority;
  /* Numeric mirror of priority so queue sorts are stat-first
     ('stat' > 'urgent' > 'routine' — alphabetical string sort is wrong) */
  priorityWeight: number;
  status: DiagnosticOrderStatus;
  clinicalIndication?: string;
  notes?: string;
  items: IDiagnosticOrderItem[];
  specimen?: IDiagnosticOrderSpecimen;
  orderedAt: Date;
  acceptedAt?: Date;
  performedAt?: Date;
  completedAt?: Date;
  cancelledAt?: Date;
  cancellationReason?: string;
  acceptedBy?: mongoose.Types.ObjectId; // User
  startedBy?: mongoose.Types.ObjectId; // User
  performedBy?: mongoose.Types.ObjectId; // User
  performedByName?: string;
  cancelledBy?: mongoose.Types.ObjectId; // User
  billedInvoice?: mongoose.Types.ObjectId; // set once, via invoiceService bridge
  createdAt: Date;
  updatedAt: Date;
}

const itemSchema = new Schema<IDiagnosticOrderItem>(
  {
    service: { type: Schema.Types.ObjectId, ref: 'Service', required: true },
    serviceCode: { type: String, required: true, trim: true },
    serviceName: { type: String, required: true, trim: true },
    bodyPart: { type: String, trim: true, maxlength: 120 },
  },
  { _id: false }
);

const specimenSchema = new Schema<IDiagnosticOrderSpecimen>(
  {
    type: { type: String, required: true, trim: true, maxlength: 80 },
    accessionNumber: { type: String, required: true, trim: true, uppercase: true },
    collectedAt: { type: Date, required: true },
    collectedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    collectedByName: { type: String, trim: true },
    notes: { type: String, trim: true, maxlength: 500 },
  },
  { _id: false }
);

const diagnosticOrderSchema = new Schema<IDiagnosticOrderDocument>(
  {
    domain: { type: String, enum: DIAGNOSTIC_DOMAINS, required: true, index: true },
    /* Numbered BEFORE insert (unique non-sparse) like payments — no placeholder poison pills */
    orderNumber: { type: String, unique: true, required: true, index: true },
    patient: { type: Schema.Types.ObjectId, ref: 'Patient', required: true, index: true },
    visit: { type: Schema.Types.ObjectId, ref: 'Visit' },
    appointment: { type: Schema.Types.ObjectId, ref: 'Appointment', index: true },
    orderingDoctor: { type: Schema.Types.ObjectId, ref: 'Doctor', required: true, index: true },
    department: { type: Schema.Types.ObjectId, ref: 'Department', index: true },
    priority: { type: String, enum: DIAGNOSTIC_PRIORITIES, default: 'routine', index: true },
    priorityWeight: { type: Number, default: 0, index: true },
    status: { type: String, enum: DIAGNOSTIC_ORDER_STATUSES, default: 'ordered', index: true },
    clinicalIndication: { type: String, trim: true, maxlength: 1000 },
    notes: { type: String, trim: true, maxlength: 1000 },
    items: { type: [itemSchema], validate: [(v: unknown[]) => v.length > 0 && v.length <= 20, 'بين عنصر وعشرين لعناصر الطلب'] },
    specimen: { type: specimenSchema, default: undefined },
    orderedAt: { type: Date, default: Date.now },
    acceptedAt: Date,
    performedAt: Date,
    completedAt: Date,
    cancelledAt: Date,
    cancellationReason: { type: String, trim: true, maxlength: 500 },
    acceptedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    startedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    performedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    performedByName: { type: String, trim: true },
    cancelledBy: { type: Schema.Types.ObjectId, ref: 'User' },
    /* Billing bridge: exactly one invoice per order, enforced by a partial
       unique index on the INVOICE side (mirrors visit/appointment uniques) */
    billedInvoice: { type: Schema.Types.ObjectId, ref: 'Invoice', default: null },
  },
  { timestamps: true }
);

/* Query-pattern indexes (§20) */
diagnosticOrderSchema.index({ patient: 1, orderedAt: -1 });
diagnosticOrderSchema.index({ patient: 1, status: 1 });
diagnosticOrderSchema.index({ orderingDoctor: 1, orderedAt: -1 });
diagnosticOrderSchema.index({ department: 1, status: 1 });
diagnosticOrderSchema.index({ domain: 1, status: 1, orderedAt: -1 });
diagnosticOrderSchema.index({ visit: 1 });
/* Specimen accession uniqueness — SPARSE (not partial): the query planner
   cannot pair a $regex prefix with a $type partial filter, which would force
   a COLLSCAN on search. Sparse indexes are fully usable for prefix lookups
   while still skipping orders without a specimen subdoc. */
diagnosticOrderSchema.index(
  { 'specimen.accessionNumber': 1 },
  { unique: true, sparse: true }
);

export default mongoose.models.DiagnosticOrder ||
  mongoose.model<IDiagnosticOrderDocument>('DiagnosticOrder', diagnosticOrderSchema);
