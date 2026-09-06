import Notification from '../models/Notification';
import User from '../models/User';
import HospitalSettings from '../models/HospitalSettings';
import { emitNotification } from '../utils/socket';
import { sendTelegramMessage } from '../utils/telegramBot';
import { sendEmail } from '../config/nodemailer';
import { logger, fireAndForget } from '../utils/logger';

export type Channel = 'in_app' | 'telegram' | 'email' | 'sms';

export interface NotifyOptions {
  userIds: string[];
  type: 'appointment' | 'reminder' | 'system' | 'message' | 'review';
  title: string;
  message: string;
  relatedId?: string;
  channels?: Channel[];
}

/**
 * Unified notification dispatch.
 * - in_app is always delivered (DB doc + socket)
 * - telegram/email/sms are best-effort, controlled by user linkage + hospital settings
 * SMS is an interface stub for a future provider integration.
 */
export async function notify(options: NotifyOptions): Promise<void> {
  const { userIds, type, title, message, relatedId } = options;
  if (!userIds?.length) return;

  let settings: any = null;
  try {
    settings = await HospitalSettings.getSingleton();
  } catch {
    /* settings optional */
  }
  const ns = settings?.notificationSettings || {};

  // One batched lookup instead of two findByIds per recipient (N+1)
  const users = await User.find({ _id: { $in: userIds } }).select('telegramChatId email');
  const userMap = new Map(users.map((u) => [u._id.toString(), u]));

  await Promise.allSettled(
    userIds.map(async (userId) => {
      const user = userMap.get(userId);

      // 1. In-app (always)
      try {
        const notification = await Notification.create({ user: userId, title, message, type, relatedId });
        emitNotification(userId, notification);
      } catch (e) {
        logger.error('[NOTIFY] in_app failed', { error: String(e), userId });
      }

      // 2. Telegram — external call must never block or fail the request
      if ((options.channels?.includes('telegram') ?? true) && ns.telegramEnabled !== false && user?.telegramChatId) {
        fireAndForget(
          sendTelegramMessage(user.telegramChatId, `<b>${escapeHtml(title)}</b>\n\n${message}`),
          `telegram:${userId}`
        );
      }

      // 3. Email
      if (options.channels?.includes('email') && ns.emailEnabled !== false && user?.email) {
        fireAndForget(sendEmail(user.email, title, `<p>${message}</p>`), `email:${userId}`);
      }

      // 4. SMS — stub ready for future provider (NPHIES-era integrations)
      if (options.channels?.includes('sms') && ns.smsEnabled) {
        logger.info(`[SMS-STUB] would send to user ${userId}: ${title}`);
      }
    })
  );
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
