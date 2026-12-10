import { Response, NextFunction } from 'express';
import User from '../models/User';
import { AuthRequest } from '../types';
import { logger } from '../utils/logger';
import { generateTelegramLinkToken, getBotUsername, sendTelegramMessage } from '../utils/telegramBot';

export const generateLink = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const user = await User.findById(req.user?.id);
    if (!user) {
      res.status(404).json({ message: 'المستخدم غير موجود' });
      return;
    }

    const botToken = process.env.TELEGRAM_BOT_TOKEN;
    if (!botToken) {
      res.status(503).json({ message: 'خدمة Telegram غير مهيأة على هذا الخادم' });
      return;
    }

    const botName = getBotUsername();
    if (!botName) {
      res.status(503).json({ message: 'تعذر الاتصال ببوت Telegram' });
      return;
    }

    const token = generateTelegramLinkToken(user._id.toString());
    const link = `https://t.me/${botName}?start=${token}`;

    logger.info(`[TG LINK] link generated for userId=${user._id}`);

    res.json({
      success: true,
      link,
      expiresAt: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
    });
  } catch (error) {
    next(error);
  }
};

export const unlinkTelegram = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const user = await User.findById(req.user?.id);
    if (!user) {
      res.status(404).json({ message: 'المستخدم غير موجود' });
      return;
    }

    if (!user.telegramChatId) {
      res.status(400).json({ message: 'حسابك غير مرتبط بـ Telegram' });
      return;
    }

    user.telegramChatId = undefined;
    user.telegramUsername = undefined;
    user.telegramLinkedAt = undefined;
    await user.save();

    res.json({ success: true, message: 'تم إلغاء الربط بنجاح' });
  } catch (error) {
    next(error);
  }
};

export const getStatus = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const user = await User.findById(req.user?.id);
    if (!user) {
      res.status(404).json({ message: 'المستخدم غير موجود' });
      return;
    }

    res.json({
      success: true,
      linked: !!user.telegramChatId,
      telegramUsername: user.telegramUsername || null,
      linkedAt: user.telegramLinkedAt || null,
    });
  } catch (error) {
    next(error);
  }
};

export const testBot = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const user = await User.findById(req.user?.id);
    if (!user) {
      res.status(404).json({ message: 'المستخدم غير موجود' });
      return;
    }

    if (!user.telegramChatId) {
      res.status(400).json({ message: 'حسابك غير مرتبط بـ Telegram. يرجى الربط أولاً.' });
      return;
    }

    const sent = await sendTelegramMessage(
      user.telegramChatId,
      '🧪 <b>رسالة اختبار</b>\n\n' +
      'مرحباً! هذا اختبار للتأكد من أن البوت يعمل بشكل صحيح.\n' +
      `👤 المستخدم: ${user.name}\n` +
      `📧 البريد: ${user.email}`
    );

    if (sent) {
      res.json({ success: true, message: 'تم إرسال رسالة الاختبار بنجاح. تحقق من Telegram.' });
    } else {
      res.status(500).json({ message: 'فشل إرسال رسالة الاختبار.' });
    }
  } catch (error) {
    next(error);
  }
};
