import { Response, NextFunction } from 'express';
import AuditLog from '../models/AuditLog';
import { AuthRequest } from '../types';
import { PERMISSIONS } from '../constants/permissions';

export const getAuditLogs = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { page = '1', limit = '50', action, actorRole, actorId, resourceType, resourceId, from, to, search } = req.query;

    const query: any = {};
    if (action) query.action = { $regex: String(action).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
    if (actorRole) query.actorRole = actorRole;
    if (actorId) query.actor = actorId;
    if (resourceType) query.resourceType = resourceType;
    if (resourceId) query.resourceId = resourceId;
    if (from || to) {
      query.createdAt = {};
      if (from) query.createdAt.$gte = new Date(String(from));
      if (to) query.createdAt.$lte = new Date(String(to));
    }
    if (search) {
      query.actorName = { $regex: String(search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
    }

    const pageNum = Number(page);
    const limitNum = Math.min(Number(limit), 100);

    const [logs, total] = await Promise.all([
      AuditLog.find(query).sort({ createdAt: -1 }).skip((pageNum - 1) * limitNum).limit(limitNum),
      AuditLog.countDocuments(query),
    ]);

    res.json({
      success: true,
      logs,
      pagination: { page: pageNum, limit: limitNum, total, pages: Math.ceil(total / limitNum) },
    });
  } catch (error) {
    next(error);
  }
};

export const getAuditLogStats = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000);

    const [byAction, byActorRole, last24h] = await Promise.all([
      AuditLog.aggregate([{ $match: { createdAt: { $gte: since } } }, { $group: { _id: '$action', count: { $sum: 1 } } }, { $sort: { count: -1 } }, { $limit: 15 }]),
      AuditLog.aggregate([{ $match: { createdAt: { $gte: since } } }, { $group: { _id: '$actorRole', count: { $sum: 1 } } }, { $sort: { count: -1 } }]),
      AuditLog.countDocuments({ createdAt: { $gte: since } }),
    ]);

    res.json({ success: true, stats: { last24h, byAction, byActorRole } });
  } catch (error) {
    next(error);
  }
};
