import { Router } from 'express';
import { getAuditLogs, getAuditLogStats } from '../controllers/auditController';
import { protect, requirePermission } from '../middleware/auth';
import { PERMISSIONS } from '../constants/permissions';

const router = Router();

router.use(protect);

router.get('/stats', requirePermission(PERMISSIONS.AUDIT_VIEW), getAuditLogStats);
router.get('/', requirePermission(PERMISSIONS.AUDIT_VIEW), getAuditLogs);

export default router;
