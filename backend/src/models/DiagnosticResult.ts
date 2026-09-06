import mongoose, { Schema, Document } from 'mongoose';
import type { DiagnosticDomain } from './DiagnosticOrder';

/* ============================================================
   DiagnosticResult — result/report container, ONE per order.
   Result lifecycle is deliberately separate from the order's
   operational status (§2): draft → final → amended.

   IMMUTABILITY (§7): a finalized entry is never edited in place.
   Corrections append a NEW version with the previous content as
   base; every version keeps who/when/why. Doctor review notes are
   stored separately from technician output (§8).
   ============================================================ */

export type DiagnosticResultStatus = 'draft' | 'final' | 'amended';

export const DIAGNOSTIC_RESULT_STATUSES: DiagnosticResultStatus[] = ['draft', 'final', 'amended'];

export type ResultFlag = 'normal' | 'low' | 'high' | 'critical' | 'abnormal';

export interface ILabValue {
  code?: string;
  name: string;
  /* Exactly one of the three carries the measurement */
  valueNumeric?: number;
  valueText?: string;
  valueBoolean?: boolean;
  unit?: string;
  refLow?: number;
  refHigh?: number;
  refText?: string;
  criticalLow?: number;
  criticalHigh?: number;
  flag?: ResultFlag;
  comment?: string;
}

export interface IResultVersion {
  version: number;
  /* Lab structured values */
  values?: ILabValue[];
  /* Radiology narrative */
  findings?: string;
  impression?: string;
  reportText?: string;
  enteredBy: mongoose.Types.ObjectId; // User
  enteredByName?: string;
  finalizedAt?: Date;
  amendmentReason?: string;
  amendedBy?: mongoose.Types.ObjectId; // User
  amendedByName?: string;
}

export interface IDiagnosticResultDocument extends Document {
  order: mongoose.Types.ObjectId; // unique — one result per order
  kind: DiagnosticDomain; // mirrors the order domain
  status: DiagnosticResultStatus;
  currentVersion: number;
  versions: IResultVersion[];
  finalizedAt?: Date;
  /* Doctor review — separate from technician content (§8) */
  reviewedBy?: mongoose.Types.ObjectId;
  reviewedByName?: string;
  reviewedAt?: Date;
  doctorNotes?: string;
  createdAt: Date;
  updatedAt: Date;
}

const labValueSchema = new Schema<ILabValue>(
  {
    code: { type: String, trim: true, maxlength: 60 },
    name: { type: String, required: true, trim: true, maxlength: 200 },
    valueNumeric: { type: Number },
    valueText: { type: String, trim: true, maxlength: 500 },
    valueBoolean: { type: Boolean },
    unit: { type: String, trim: true, maxlength: 40 },
    refLow: { type: Number },
    refHigh: { type: Number },
    refText: { type: String, trim: true, maxlength: 120 },
    criticalLow: { type: Number },
    criticalHigh: { type: Number },
    flag: { type: String, enum: ['normal', 'low', 'high', 'critical', 'abnormal'] },
    comment: { type: String, trim: true, maxlength: 300 },
  },
  { _id: false }
);

const versionSchema = new Schema<IResultVersion>(
  {
    version: { type: Number, required: true },
    values: { type: [labValueSchema], default: undefined },
    findings: { type: String, trim: true, maxlength: 8000 },
    impression: { type: String, trim: true, maxlength: 4000 },
    reportText: { type: String, trim: true, maxlength: 8000 },
    enteredBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    enteredByName: { type: String, trim: true },
    finalizedAt: Date,
    amendmentReason: { type: String, trim: true, maxlength: 500 },
    amendedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    amendedByName: { type: String, trim: true },
  },
  { _id: false }
);

const diagnosticResultSchema = new Schema<IDiagnosticResultDocument>(
  {
    order: { type: Schema.Types.ObjectId, ref: 'DiagnosticOrder', unique: true, required: true, index: true },
    kind: { type: String, enum: ['lab', 'radiology'], required: true },
    status: { type: String, enum: DIAGNOSTIC_RESULT_STATUSES, required: true, index: true },
    currentVersion: { type: Number, default: 0 },
    versions: { type: [versionSchema], default: [] },
    finalizedAt: Date,
    reviewedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    reviewedByName: { type: String, trim: true },
    reviewedAt: Date,
    doctorNotes: { type: String, trim: true, maxlength: 4000 },
  },
  { timestamps: true }
);

diagnosticResultSchema.index({ status: 1, updatedAt: -1 });

/* Derive the abnormal flag server-side when the technician did not pin one
   explicitly. Numeric vs reference range wins; text/boolean stay manual. */
export function deriveLabValueFlag(v: ILabValue): ResultFlag {
  if (v.flag) return v.flag;
  if (typeof v.valueNumeric === 'number' && Number.isFinite(v.valueNumeric)) {
    const x = v.valueNumeric;
    if (typeof v.criticalLow === 'number' && x <= v.criticalLow) return 'critical';
    if (typeof v.criticalHigh === 'number' && x >= v.criticalHigh) return 'critical';
    if (typeof v.refLow === 'number' && x < v.refLow) return 'low';
    if (typeof v.refHigh === 'number' && x > v.refHigh) return 'high';
    return 'normal';
  }
  return 'abnormal';
}

export default mongoose.models.DiagnosticResult ||
  mongoose.model<IDiagnosticResultDocument>('DiagnosticResult', diagnosticResultSchema);
