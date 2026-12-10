import { Request } from 'express';
import mongoose from 'mongoose';
import AuditLog, { IAuditLogDocument } from '../models/AuditLog';
import { AuthRequest } from '../types';
import { logger } from '../utils/logger';

export interface AuditEntry {
  action: string;
  resource: string;
  resourceId?: string;
  metadata?: Record<string, any>;
}

/* The recorded address comes from the socket (or, when TRUST_PROXY is set,
   from Express' own proxy-aware resolution) — never straight from a header,
   which the caller controls. */
function extractIp(req: Request): string {
  const ip = req.ip || req.socket?.remoteAddress || '';
  return String(ip).replace(/^::ffff:/, '').slice(0, 60);
}

/**
 * Fire-and-forget audit logging. Never throws into the request path.
 */
export async function logAudit(req: AuthRequest, entry: AuditEntry): Promise<void> {
  try {
    const doc: Partial<IAuditLogDocument> = {
      actor: req.user?.id ? new mongoose.Types.ObjectId(req.user.id) : undefined,
      actorRole: req.user?.role,
      action: entry.action,
      resource: entry.resource,
      resourceId: entry.resourceId,
      ip: extractIp(req),
      userAgent: (req.headers['user-agent'] as string)?.slice(0, 300),
      metadata: entry.metadata,
      createdAt: new Date(), // schema runs with timestamps:false (capped collection)
    };
    if (!doc.actorName && req.user?.id) {
      // best-effort denormalized name; ignore failures
      const User = mongoose.model('User');
      const u = await User.findById(req.user.id).select('name').lean();
      doc.actorName = (u as any)?.name;
    }
    await AuditLog.create(doc);
  } catch (error) {
    logger.error('[AUDIT] failed to write audit log', { message: error instanceof Error ? error.message : String(error) });
  }
}
