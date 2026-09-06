import mongoose, { Schema, Document } from 'mongoose';

export interface IAuditLogDocument extends Document {
  actor?: mongoose.Types.ObjectId; // undefined for system/anonymous
  actorRole?: string;
  actorName?: string; // denormalized snapshot
  action: string; // e.g. appointments.approve
  resource: string; // e.g. Appointment
  resourceId?: string;
  ip?: string;
  userAgent?: string;
  metadata?: Record<string, any>;
  createdAt: Date;
}

const auditLogSchema = new Schema<IAuditLogDocument>(
  {
    actor: { type: Schema.Types.ObjectId, ref: 'User', index: true },
    actorRole: { type: String },
    actorName: { type: String },
    action: { type: String, required: true, index: true },
    resource: { type: String, required: true },
    resourceId: { type: String, index: true },
    ip: { type: String },
    userAgent: { type: String },
    metadata: { type: Schema.Types.Mixed },
    /* Set manually by logAudit — schema runs timestamps:false (capped collection) */
    createdAt: { type: Date },
  },
  {
    timestamps: false,
    /* NOT capped: an ERP audit trail must never silently evict history.
       Retention/archival, if ever needed, must be an explicit,
       audited export-and-purge procedure — not silent ring-buffer loss. */
  }
);

auditLogSchema.index({ createdAt: -1 });
/* Audit page filter combinations (action / role), newest first */
auditLogSchema.index({ action: 1, createdAt: -1 });
auditLogSchema.index({ actorRole: 1, createdAt: -1 });
auditLogSchema.set('timestamps', false);

// Append-only: block updates and deletes at the schema level
auditLogSchema.pre(['updateOne', 'deleteOne', 'deleteMany', 'findOneAndUpdate', 'findOneAndDelete'], function (next) {
  next(new Error('AuditLog is append-only'));
});

export default mongoose.model<IAuditLogDocument>('AuditLog', auditLogSchema);
