import axios from 'axios';
import User from '../models/User';
import Appointment from '../models/Appointment';
import Doctor from '../models/Doctor';
import Patient from '../models/Patient';
import Notification from '../models/Notification';
import { formatArabicDate, formatTime12h } from './helpers';
import { emitNotification } from './socket';
import { logger } from './logger';

const TELEGRAM_API = 'https://api.telegram.org/bot';

let botToken: string;
let botUsername: string;
let pollingOffset = 0;
let pollingRunning = false;

const api = async (method: string, data?: any) => {
  const url = `${TELEGRAM_API}${botToken}/${method}`;
  logger.info(`[TG API] -> ${method}`);
  try {
    const res = await axios.post(url, data);
    logger.info(`[TG API] ok ${method}`);
    return res;
  } catch (err: any) {
    logger.error(`[TG API] ${method} failed`, { reason: err.response?.data?.description || err.message });
    throw err;
  }
};

const telegramLinkTokens = new Map<string, { userId: string; expiresAt: number }>();

const CLEANUP_INTERVAL = 60_000;
setInterval(() => {
  const now = Date.now();
  for (const [key, val] of telegramLinkTokens) {
    if (val.expiresAt < now) telegramLinkTokens.delete(key);
  }
}, CLEANUP_INTERVAL);

export const generateTelegramLinkToken = (userId: string): string => {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  let token = '';
  for (let i = 0; i < 10; i++) token += chars.charAt(Math.floor(Math.random() * chars.length));

  telegramLinkTokens.set(token, { userId, expiresAt: Date.now() + 10 * 60 * 1000 });
  logger.info(`[TG LINK] token generated for userId=${userId}`);
  return token;
};

export const verifyTelegramLinkToken = (token: string): { userId: string } | null => {
  const entry = telegramLinkTokens.get(token);
  if (!entry) return null;
  if (entry.expiresAt < Date.now()) {
    telegramLinkTokens.delete(token);
    return null;
  }
  telegramLinkTokens.delete(token);
  return { userId: entry.userId };
};

export const sendTelegramMessage = async (chatId: number, text: string, replyMarkup?: any): Promise<boolean> => {
  logger.info(`[TG SEND] to chatId=${chatId} length=${text.length}`);
  try {
    const payload: any = {
      chat_id: chatId,
      text,
      parse_mode: 'HTML',
    };
    if (replyMarkup) {
      payload.reply_markup = replyMarkup;
    }
    await api('sendMessage', payload);
    logger.info(`[TG SEND] delivered to chatId=${chatId}`);
    return true;
  } catch (error: any) {
    logger.error(`[TG SEND] failed chatId=${chatId}`, { reason: error.response?.data?.description || error.message });
    return false;
  }
};

export const sendAppointmentBookedMessage = async (chatId: number, appointment: any, doctorName: string, patientName: string): Promise<void> => {
  const formattedDate = formatArabicDate(new Date(appointment.date));
  const timeStr = `${formatTime12h(appointment.startTime)} - ${formatTime12h(appointment.endTime)}`;

  const text = [
    `✅ <b>تم حجز موعد جديد</b>`,
    ``,
    `👨‍⚕️ <b>الطبيب:</b> د. ${doctorName}`,
    `👤 <b>المريض:</b> ${patientName}`,
    `📅 <b>التاريخ:</b> ${formattedDate}`,
    `🕐 <b>الوقت:</b> ${timeStr}`,
    `🔢 <b>رقم الدور:</b> ${appointment.queueNumber || '—'}`,
    `💰 <b>التكلفة:</b> ${appointment.amount} ر.س`,
    appointment.reason ? `📝 <b>السبب:</b> ${appointment.reason}` : '',
  ].filter(Boolean).join('\n');

  const keyboard = {
    inline_keyboard: [
      [
        {
          text: '❌ إلغاء الموعد',
          callback_data: `cancel:${appointment._id.toString()}`,
        },
      ],
    ],
  };

  await sendTelegramMessage(chatId, text, keyboard);
};

export const sendQueueUpdateMessage = async (chatId: number, queueNumber: number, doctorName: string, date: Date): Promise<void> => {
  const formattedDate = formatArabicDate(date);
  const text = [
    `📌 <b>تحديث رقم الدور</b>`,
    ``,
    `👨‍⚕️ <b>الطبيب:</b> د. ${doctorName}`,
    `📅 <b>التاريخ:</b> ${formattedDate}`,
    `🔢 <b>دورك الحالي:</b> رقم ${queueNumber}`,
  ].join('\n');

  await sendTelegramMessage(chatId, text);
};

export const sendTreatmentMessage = async (chatId: number, doctorName: string, date: Date, treatment: string): Promise<void> => {
  const formattedDate = formatArabicDate(date);
  const text = [
    `💊 <b>تم تسجيل علاجك</b>`,
    ``,
    `👨‍⚕️ <b>الطبيب:</b> د. ${doctorName}`,
    `📅 <b>التاريخ:</b> ${formattedDate}`,
    ``,
    `📋 <b>العلاج:</b>`,
    treatment,
  ].join('\n');

  await sendTelegramMessage(chatId, text);
};

export const sendAppointmentCompletedMessage = async (chatId: number, doctorName: string, date: Date): Promise<void> => {
  const formattedDate = formatArabicDate(date);
  const text = [
    `✅ <b>تم اكتمال الكشف بنجاح</b>`,
    ``,
    `👨‍⚕️ <b>الطبيب:</b> د. ${doctorName}`,
    `📅 <b>التاريخ:</b> ${formattedDate}`,
    ``,
    `نتمنى لكم صحة وعافية 🌿`,
  ].join('\n');

  await sendTelegramMessage(chatId, text);
};

export const initializeBot = async () => {
  botToken = process.env.TELEGRAM_BOT_TOKEN || '';
  logger.info(`[TG INIT] token present: ${!!process.env.TELEGRAM_BOT_TOKEN}`);
  if (!botToken) {
    logger.warn('[TG INIT] TELEGRAM_BOT_TOKEN not set — bot disabled');
    return;
  }

  try {
    const res = await api('getMe');
    const data = res.data as any;
    botUsername = data.result.username;
    logger.info(`[TG INIT] bot online @${botUsername}`);
  } catch (err: any) {
    logger.error('[TG INIT] getMe failed', { reason: err.response?.data?.description || err.message });
    return;
  }

  startPolling();
};

const startPolling = () => {
  if (pollingRunning) return;
  pollingRunning = true;
  pollUpdates();
};

const pollUpdates = async () => {
  if (!botToken) return;

  try {
    const res = await api('getUpdates', {
      offset: pollingOffset,
      timeout: 30,
      allowed_updates: ['message', 'callback_query'],
    });

    const updates = (res.data as any).result;
    if (updates.length > 0) {
      logger.info(`[TG POLL] received ${updates.length} update(s)`);
    }
    for (const update of updates) {
      pollingOffset = update.update_id + 1;

      if (update.message) {
        logger.info(`[TG MSG] from=${update.message.from?.id}`);
        await handleMessage(update.message);
      }
      if (update.callback_query) {
        logger.info(`[TG CB] from=${update.callback_query.from?.id} data=${update.callback_query.data}`);
        await handleCallbackQuery(update.callback_query);
      }
    }
  } catch (error: any) {
    logger.error('[TG POLL] polling error', { reason: error.response?.data?.description || error.message });
    await new Promise((r) => setTimeout(r, 3000));
  }

  if (pollingRunning) {
    pollUpdates();
  }
};

const handleMessage = async (message: any) => {
  const chatId = message.chat.id;
  const text = message.text || '';
  const from = message.from;

  if (text.startsWith('/start')) {
    const parts = text.split(' ');
    if (parts.length < 2) {
      await sendTelegramMessage(chatId,
        `👋 مرحباً! أنا بوت مستشفى النيل التخصصي.\n\n` +
        `لربط حسابك، افتح رابط الربط من تطبيق مستشفى النيل التخصصي.`
      );
      return;
    }

    const linkToken = parts[1];
    const decoded = verifyTelegramLinkToken(linkToken);
    if (!decoded) {
      await sendTelegramMessage(chatId, '❌ رابط الربط غير صالح أو منتهي الصلاحية. يرجى طلب رابط جديد من التطبيق.');
      return;
    }

    const user = await User.findById(decoded.userId);
    if (!user) {
      await sendTelegramMessage(chatId, '❌ المستخدم غير موجود.');
      return;
    }

    if (user.telegramChatId && user.telegramChatId !== chatId) {
      await sendTelegramMessage(chatId, '⚠️ هذا الحساب مرتبط بمستخدم آخر بالفعل.');
      return;
    }

    const existingUser = await User.findOne({ telegramChatId: chatId });
    if (existingUser && existingUser._id.toString() !== decoded.userId) {
      await sendTelegramMessage(chatId, '❌ هذا الحساب Telegram مرتبط بحساب مستشفى النيل التخصصي آخر بالفعل. يرجى إلغاء الربط الحالي أولاً.');
      return;
    }

    user.telegramChatId = chatId;
    user.telegramUsername = from.username || from.first_name;
    user.telegramLinkedAt = new Date();
    await user.save();

    await sendTelegramMessage(chatId,
      `✅ <b>تم ربط الحساب بنجاح!</b>\n\n` +
      `مرحباً ${user.name} 👋\n` +
      `الآن ستصلك إشعارات المواعيد والمستجدات عبر Telegram.`
    );

    const patient = await Patient.findOne({ user: user._id });
    if (patient) {
      const recentAppointments = await Appointment.find({
        patient: patient._id,
        status: { $in: ['pending', 'confirmed'] },
        date: { $gte: new Date() },
      })
        .populate({ path: 'doctor', populate: { path: 'user', select: 'name' } })
        .sort({ date: 1 });

      for (const apt of recentAppointments) {
        const doctorName = (apt.doctor as any)?.user?.name || '';
        await sendAppointmentBookedMessage(chatId, apt, doctorName, user.name);
      }
    }
  } else if (text === '/help') {
    await sendTelegramMessage(chatId,
      `📋 <b>أوامر البوت:</b>\n\n` +
      `/start - ربط حسابك\n` +
      `/unlink - إلغاء الربط\n` +
      `/status - حالة الربط\n` +
      `/help - عرض المساعدة`
    );
  } else if (text === '/unlink') {
    const user = await User.findOne({ telegramChatId: chatId });
    if (!user) {
      await sendTelegramMessage(chatId, '❌ حسابك غير مرتبط بأي مستخدم.');
      return;
    }
    user.telegramChatId = undefined;
    user.telegramUsername = undefined;
    user.telegramLinkedAt = undefined;
    await user.save();
    await sendTelegramMessage(chatId, '✅ تم إلغاء الربط بنجاح.');
  } else if (text === '/status') {
    const user = await User.findOne({ telegramChatId: chatId });
    if (!user) {
      await sendTelegramMessage(chatId, '❌ حسابك غير مرتبط.');
      return;
    }
    await sendTelegramMessage(chatId,
      `✅ <b>حسابك مرتبط</b>\n\n` +
      `👤 الاسم: ${user.name}\n` +
      `📧 البريد: ${user.email}\n` +
      `🔗 تم الربط: ${user.telegramLinkedAt ? new Date(user.telegramLinkedAt).toLocaleDateString('ar-SA') : '—'}`
    );
  }
};

const handleCallbackQuery = async (callbackQuery: any) => {
  const chatId = callbackQuery.message?.chat?.id;
  const data = callbackQuery.data || '';
  const callbackId = callbackQuery.id;

  if (!chatId || !data) return;

  if (data.startsWith('cancel:')) {
    const appointmentId = data.split(':')[1];
    const user = await User.findOne({ telegramChatId: chatId });
    if (!user) {
      await api('answerCallbackQuery', { callback_query_id: callbackId, text: 'حسابك غير مرتبط.', show_alert: true });
      return;
    }

    const appointment = await Appointment.findById(appointmentId)
      .populate({ path: 'doctor', populate: { path: 'user', select: 'name' } })
      .populate({ path: 'patient', populate: { path: 'user', select: 'name' } });

    if (!appointment) {
      await api('answerCallbackQuery', { callback_query_id: callbackId, text: 'الموعد غير موجود.', show_alert: true });
      return;
    }

    if (appointment.status === 'cancelled') {
      await api('answerCallbackQuery', { callback_query_id: callbackId, text: 'هذا الموعد ملغى بالفعل.', show_alert: true });
      return;
    }

    if (appointment.status === 'completed') {
      await api('answerCallbackQuery', { callback_query_id: callbackId, text: 'هذا الموعد مكتمل بالفعل.', show_alert: true });
      return;
    }

    const patient = await appointment.populate('patient');
    const patientDoc = patient.patient as any;
    if (patientDoc?.user?.toString() !== user._id.toString()) {
      await api('answerCallbackQuery', { callback_query_id: callbackId, text: 'هذا الموعد ليس لك.', show_alert: true });
      return;
    }

    const formattedDate = formatArabicDate(new Date(appointment.date));
    const doctorName = (appointment.doctor as any)?.user?.name || '';

    const confirmText = [
      `⚠️ <b>تأكيد إلغاء الموعد</b>`,
      ``,
      `👨‍⚕️ الطبيب: د. ${doctorName}`,
      `📅 التاريخ: ${formattedDate}`,
      `🕐 الوقت: ${formatTime12h(appointment.startTime)} - ${formatTime12h(appointment.endTime)}`,
      ``,
      `هل أنت متأكد من الإلغاء؟`,
    ].join('\n');

    const confirmKeyboard = {
      inline_keyboard: [
        [
          { text: '✅ نعم، إلغاء', callback_data: `confirm_cancel:${appointmentId}` },
          { text: '❌ لا، تراجع', callback_data: `no_cancel:${appointmentId}` },
        ],
      ],
    };

    await api('editMessageText', {
      chat_id: chatId,
      message_id: callbackQuery.message.message_id,
      text: confirmText,
      parse_mode: 'HTML',
      reply_markup: confirmKeyboard,
    });

    await api('answerCallbackQuery', { callback_query_id: callbackId });
  } else if (data.startsWith('confirm_cancel:')) {
    const appointmentId = data.split(':')[1];

    const user = await User.findOne({ telegramChatId: chatId });
    if (!user) {
      await api('answerCallbackQuery', { callback_query_id: callbackId, text: 'حسابك غير مرتبط.', show_alert: true });
      return;
    }

    const appointment = await Appointment.findById(appointmentId);
    if (!appointment) {
      await api('answerCallbackQuery', { callback_query_id: callbackId, text: 'الموعد غير موجود.', show_alert: true });
      return;
    }

    if (appointment.status === 'cancelled') {
      await api('editMessageText', {
        chat_id: chatId,
        message_id: callbackQuery.message.message_id,
        text: 'ℹ️ هذا الموعد ملغى بالفعل.',
        parse_mode: 'HTML',
      });
      await api('answerCallbackQuery', { callback_query_id: callbackId });
      return;
    }

    if (appointment.status === 'completed') {
      await api('editMessageText', {
        chat_id: chatId,
        message_id: callbackQuery.message.message_id,
        text: 'ℹ️ هذا الموعد مكتمل بالفعل.',
        parse_mode: 'HTML',
      });
      await api('answerCallbackQuery', { callback_query_id: callbackId });
      return;
    }

    const patient = await appointment.populate('patient');
    const patientDoc = patient.patient as any;
    if (patientDoc?.user?.toString() !== user._id.toString()) {
      await api('answerCallbackQuery', { callback_query_id: callbackId, text: 'هذا الموعد ليس لك.', show_alert: true });
      return;
    }

    appointment.status = 'cancelled';
    appointment.cancelledBy = 'patient';
    appointment.cancellationReason = 'تم الإلغاء عبر Telegram';
    await appointment.save();

    const remaining = await Appointment.find({
      doctor: appointment.doctor,
      date: appointment.date,
      status: { $nin: ['cancelled', 'completed'] },
      _id: { $ne: appointment._id },
    }).sort({ startTime: 1 }).populate({ path: 'patient', populate: { path: 'user', select: '_id telegramChatId' } });

    for (let i = 0; i < remaining.length; i++) {
      remaining[i].queueNumber = i + 1;
      await remaining[i].save();
    }

    const doctorPopulated = await Doctor.findById(appointment.doctor).populate('user', 'name');
    const doctorName = (doctorPopulated?.user as any)?.name || '';

    for (const apt of remaining) {
      const p = (apt.patient as any)?.user;
      if (p?._id && p.telegramChatId && apt.queueNumber) {
        sendQueueUpdateMessage(p.telegramChatId, apt.queueNumber, doctorName, new Date(apt.date));
      }
    }

    const formattedDate = formatArabicDate(new Date(appointment.date));

    if (doctorPopulated?.user) {
      const cancelNotif = await Notification.create({
        user: doctorPopulated.user._id,
        title: 'إلغاء موعد من مريض',
        message: `ألغى المريض ${user.name} موعده ${formattedDate}`,
        type: 'appointment',
        relatedId: appointment._id.toString(),
      });
      emitNotification(doctorPopulated.user._id.toString(), cancelNotif);
    }

    await api('editMessageText', {
      chat_id: chatId,
      message_id: callbackQuery.message.message_id,
      text: [
        `✅ <b>تم إلغاء الموعد بنجاح</b>`,
        ``,
        `👨‍⚕️ الطبيب: د. ${doctorName}`,
        `📅 التاريخ: ${formattedDate}`,
        `🕐 الوقت: ${formatTime12h(appointment.startTime)} - ${formatTime12h(appointment.endTime)}`,
      ].join('\n'),
      parse_mode: 'HTML',
    });

    await api('answerCallbackQuery', { callback_query_id: callbackId, text: 'تم إلغاء الموعد بنجاح.', show_alert: true });
  } else if (data.startsWith('no_cancel:')) {
    await api('editMessageText', {
      chat_id: chatId,
      message_id: callbackQuery.message.message_id,
      text: '👍 تم الإبقاء على الموعد.',
      parse_mode: 'HTML',
    });
    await api('answerCallbackQuery', { callback_query_id: callbackId });
  }
};

export const getBotUsername = () => botUsername;

export const stopPolling = () => {
  pollingRunning = false;
};
