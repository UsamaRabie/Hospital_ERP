import { Response, NextFunction } from 'express';
import { AuthRequest } from '../types';
import { logAudit } from '../services/auditService';

/* Money surfaces had no audit trail at all: an invoice could be issued, a
   payment taken, an expense approved or a treasury transfer completed with no
   record of who did it. This logs every successful write on a mounted router.
   The action name is built from the server-side route pattern, never from the
   request body. */
export const auditMutations = (req: AuthRequest, res: Response, next: NextFunction): void => {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
    next();
    return;
  }
  res.on('finish', () => {
    if (res.statusCode >= 400) return;
    const pattern = (req.route && req.route.path) || req.path;
    const action = `${req.method.toLowerCase()} ${req.baseUrl}${pattern}`;
    void logAudit(req, {
      action,
      resource: req.baseUrl.replace(/^\/api\//, ''),
      resourceId: req.params && req.params.id ? String(req.params.id) : undefined,
      metadata: { statusCode: res.statusCode },
    }).catch(() => {
      /* audit must never break the request */
    });
  });
  next();
};

export default auditMutations;
