import { Response, NextFunction } from 'express';
import Notification from '../models/Notification';
import { AuthRequest } from '../types';

export const getNotifications = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { page = '1', limit = '50' } = req.query;
    const pageNum = Number(page);
    const limitNum = Number(limit);

    const notifications = await Notification.find({ user: req.user?.id })
      .sort({ createdAt: -1 })
      .skip((pageNum - 1) * limitNum)
      .limit(limitNum);

    const unreadCount = await Notification.countDocuments({
      user: req.user?.id,
      isRead: false,
    });

    const total = await Notification.countDocuments({ user: req.user?.id });

    res.json({
      success: true,
      notifications,
      unreadCount,
      pagination: { page: pageNum, limit: limitNum, total, pages: Math.ceil(total / limitNum) },
    });
  } catch (error) {
    next(error);
  }
};

export const markAsRead = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    /* Ownership enforced in the query — users can only touch their own notifications */
    const notification = await Notification.findOne({ _id: req.params.id, user: req.user?.id });
    if (!notification) {
      res.status(404).json({ message: 'الإشعار غير موجود' });
      return;
    }

    notification.isRead = true;
    await notification.save();

    res.json({ success: true, notification });
  } catch (error) {
    next(error);
  }
};

export const markAllAsRead = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    await Notification.updateMany(
      { user: req.user?.id, isRead: false },
      { $set: { isRead: true } }
    );

    res.json({ success: true, message: 'تم تحديث جميع الإشعارات كمقروءة' });
  } catch (error) {
    next(error);
  }
};
