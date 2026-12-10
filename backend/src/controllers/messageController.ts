import { Response, NextFunction } from 'express';
import mongoose from 'mongoose';
import Message from '../models/Message';
import User from '../models/User';
import Patient from '../models/Patient';
import Doctor from '../models/Doctor';
import Appointment from '../models/Appointment';
import Visit from '../models/Visit';
import Invoice from '../models/Invoice';
import Notification from '../models/Notification';
import { AuthRequest } from '../types';
import { emitNotification, getIO } from '../utils/socket';
import { parsePagination, paginationMeta } from '../utils/pagination';
import { logger } from '../utils/logger';

/* Every non-patient role. A user whose role is not in this set is treated as
   a patient (the patient role is the only self-service role in the system). */
const STAFF_ROLES = new Set([
  'hospital_admin',
  'doctor',
  'nurse',
  'receptionist',
  'pharmacist',
  'lab_technician',
  'radiology_technician',
  'insurance_officer',
  'accountant',
  'inventory_manager',
  'procurement_officer',
  'cashier',
]);

/**
 * Who may message whom.
 *
 * The messaging screen lets any user pick a recipient, and until now the
 * endpoint accepted any receiverId: a patient could open a thread with any
 * staff account, and staff could open threads with patients they never dealt
 * with. A message is allowed when the two sides already share a care or
 * billing relationship, or when a conversation between them already exists:
 *
 *   staff <-> staff            always
 *   patient <-> their doctor   an appointment or a visit links them
 *   patient <-> other staff    an invoice for that patient exists
 *   anyone                     a thread between the two already exists
 *
 * Patient-to-patient messaging stays closed.
 */
const areAllowedToMessage = async (senderId: string, receiverId: string): Promise<boolean> => {
  if (senderId === receiverId) return false;

  const users = await User.find({ _id: { $in: [senderId, receiverId] } }).select('role');
  if (users.length !== 2) return false;
  const roleOf = (id: string) => String(users.find((u) => String(u._id) === id)?.role || '');
  const senderRole = roleOf(senderId);
  const receiverRole = roleOf(receiverId);
  const senderIsPatient = !STAFF_ROLES.has(senderRole);
  const receiverIsPatient = !STAFF_ROLES.has(receiverRole);

  if (!senderIsPatient && !receiverIsPatient) return true;
  if (senderIsPatient && receiverIsPatient) return false;

  /* Continuing a conversation that already exists is always allowed, so a
     patient can still answer a thread the hospital opened with them. */
  const existingThread = await Message.exists({
    $or: [
      { sender: senderId, receiver: receiverId },
      { sender: receiverId, receiver: senderId },
    ],
  });
  if (existingThread) return true;

  const patientUserId = senderIsPatient ? senderId : receiverId;
  const staffUserId = senderIsPatient ? receiverId : senderId;

  const patient = await Patient.findOne({ user: patientUserId }).select('_id');
  if (!patient) return false;

  const doctor = await Doctor.findOne({ user: staffUserId }).select('_id');
  if (doctor) {
    const appointment = await Appointment.exists({ patient: patient._id, doctor: doctor._id });
    if (appointment) return true;
    return Boolean(await Visit.exists({ patient: patient._id, doctor: doctor._id }));
  }

  return Boolean(await Invoice.exists({ patient: patient._id }));
};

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

    const allowed = await areAllowedToMessage(String(req.user?.id), receiverId);
    if (!allowed) {
      res.status(403).json({ success: false, message: 'لا يمكنك مراسلة هذا المستخدم' });
      return;
    }

    /* An appointment reference must be a record the sender is actually part of;
       otherwise any user could tag a message onto a stranger's visit. */
    let verifiedAppointment: string | undefined;
    if (appointmentId) {
      if (!mongoose.isValidObjectId(appointmentId)) {
        res.status(400).json({ success: false, message: 'معرّف الموعد غير صالح' });
        return;
      }
      const appointment = await Appointment.findById(appointmentId).select('patient doctor');
      if (!appointment) {
        res.status(404).json({ success: false, message: 'الموعد غير موجود' });
        return;
      }
      const [senderPatient, senderDoctor] = await Promise.all([
        Patient.findOne({ user: req.user?.id }).select('_id'),
        Doctor.findOne({ user: req.user?.id }).select('_id'),
      ]);
      const senderIsParty =
        (senderPatient && String(appointment.patient) === String(senderPatient._id)) ||
        (senderDoctor && String(appointment.doctor) === String(senderDoctor._id));
      if (!senderIsParty) {
        res.status(403).json({ success: false, message: 'لا يمكنك ربط رسالة بموعد لا يخصك' });
        return;
      }
      verifiedAppointment = String(appointment._id);
    }

    const message = await Message.create({
      sender: req.user?.id,
      receiver: receiverId,
      appointment: verifiedAppointment,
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
    } catch { /* some users may not be doctors */ }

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
