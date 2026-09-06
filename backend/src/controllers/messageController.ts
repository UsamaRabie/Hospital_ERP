import { Response, NextFunction } from 'express';
import mongoose from 'mongoose';
import Message from '../models/Message';
import Notification from '../models/Notification';
import { AuthRequest } from '../types';
import { emitNotification, getIO } from '../utils/socket';
import { parsePagination, paginationMeta } from '../utils/pagination';
import { logger } from '../utils/logger';

export const sendMessage = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { receiverId, content, appointmentId } = req.body;

    if (!receiverId || !content?.trim()) {
      res.status(400).json({ success: false, message: 'المستلم والمحتوى مطلوبان' });
      return;
    }
    if (!mongoose.isValidObjectId(receiverId)) {
      res.status(400).json({ success: false, message: 'معرّف غير صالح' });
      return;
    }

    const message = await Message.create({
      sender: req.user?.id,
      receiver: receiverId,
      appointment: appointmentId,
      content: content.trim(),
    });

    // Populate in place — avoids a redundant findById round trip
    await message.populate([{ path: 'sender', select: 'name avatar' }, { path: 'receiver', select: 'name avatar' }]);

    // Server-authoritative realtime delivery to the receiver's room
    try {
      getIO().to(receiverId).emit('newMessage', message);
    } catch {
      /* socket not ready */
    }

    // Best-effort in-app notification; must never fail the send
    try {
      const msgNotif = await Notification.create({
        user: receiverId,
        title: 'رسالة جديدة',
        message: content.substring(0, 100),
        type: 'message',
        relatedId: message._id.toString(),
      });
      emitNotification(receiverId, msgNotif);
    } catch (e) {
      logger.error('[MESSAGE] notification failed', { error: String(e) });
    }

    res.status(201).json({ success: true, message });
  } catch (error) {
    next(error);
  }
};

export const getConversation = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { userId } = req.params;
    if (!mongoose.isValidObjectId(userId)) {
      res.status(400).json({ success: false, message: 'معرّف غير صالح' });
      return;
    }

    const pagination = parsePagination(req.query as Record<string, unknown>);
    if (pagination.limit > 50) pagination.limit = 50;

    const conversationFilter = {
      $or: [
        { sender: req.user?.id, receiver: userId },
        { sender: userId, receiver: req.user?.id },
      ],
    };

    const [messages, total] = await Promise.all([
      Message.find(conversationFilter)
        .populate('sender', 'name avatar role')
        .populate('receiver', 'name avatar role')
        .sort({ createdAt: -1 })
        .skip(pagination.skip)
        .limit(pagination.limit),
      Message.countDocuments(conversationFilter),
    ]);

    await Message.updateMany(
      { sender: userId, receiver: req.user?.id, isRead: false },
      { $set: { isRead: true } }
    );

    res.json({
      success: true,
      messages: messages.reverse(),
      pagination: paginationMeta(pagination, total),
    });
  } catch (error) {
    next(error);
  }
};

export const getConversations = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = new mongoose.Types.ObjectId(req.user?.id);

    const conversations = await Message.aggregate([
      {
        $match: {
          $or: [
            { sender: userId },
            { receiver: userId },
          ],
        },
      },
      { $sort: { createdAt: -1 } },
      {
        $group: {
          _id: {
            $cond: [
              { $eq: ['$sender', userId] },
              '$receiver',
              '$sender',
            ],
          },
          lastMessage: { $first: '$$ROOT' },
          unreadCount: {
            $sum: {
              $cond: [
                { $and: [{ $eq: ['$receiver', userId] }, { $eq: ['$isRead', false] }] },
                1,
                0,
              ],
            },
          },
        },
      },
    ]);

    const populatedConversations = await Message.populate(conversations, {
      path: '_id',
      select: 'name avatar role',
      model: 'User',
    });

    const doctorIds = populatedConversations.map((c: any) => {
      const u = c._id ? (typeof c._id.toObject === 'function' ? c._id.toObject() : c._id) : null;
      return u?._id?.toString();
    }).filter(Boolean);
    const doctorMap: Record<string, string> = {};
    try {
      const doctors = await mongoose.model('Doctor').find({ user: { $in: doctorIds } }).select('_id user');
      for (const doc of doctors) {
        const uid = typeof doc.user === 'object' ? (doc.user as any)._id?.toString() : doc.user.toString();
        doctorMap[uid] = doc._id.toString();
      }
    } catch (_) { /* some users may not be doctors */ }

    const result = populatedConversations.map((c: any) => {
      const user = c._id ? (typeof c._id.toObject === 'function' ? c._id.toObject() : c._id) : null;
      return {
        ...c,
        _id: user ? { ...user, doctorId: doctorMap[user._id?.toString()] || null } : null,
      };
    });

    res.json({ success: true, conversations: result });
  } catch (error) {
    next(error);
  }
};
