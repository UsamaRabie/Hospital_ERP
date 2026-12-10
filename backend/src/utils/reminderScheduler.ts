import Appointment from '../models/Appointment';
import Notification from '../models/Notification';
import { logger } from './logger';
import { HOSPITAL_NAME_AR } from '../config/branding';
import { formatArabicDate, formatTime12h } from './helpers';
import { sendWhatsAppMessage } from './whatsapp';
import { sendTelegramMessage, sendAppointmentCompletedMessage } from './telegramBot';

function buildReminderMessage(doctorName: string, formattedDate: string, time12h: string, queueNumber?: number): string {
  const queueLine = queueNumber ? `📌 رقم دورك: ${queueNumber}` : '';
  return [
    `🔔 <b>تذكير بموعدك</b>`,
    ``,
    `👨‍⚕️ <b>الطبيب:</b> د. ${doctorName}`,
    `📅 <b>التاريخ:</b> ${formattedDate}`,
    `🕐 <b>الوقت:</b> ${time12h}`,
    queueLine,
  ].filter(Boolean).join('\n');
}

export async function autoCompletePastAppointments(): Promise<void> {
  try {
    const now = new Date();

    const pending = await Appointment.find({
      status: { $in: ['pending', 'confirmed'] },
    })
      .populate({ path: 'patient', populate: { path: 'user', select: 'name telegramChatId' } })
      .populate({ path: 'doctor', populate: { path: 'user', select: 'name' } });

    for (const apt of pending) {
      const aptEndDateTime = new Date(apt.date);
      const [eh, em] = apt.endTime.split(':').map(Number);
      aptEndDateTime.setHours(eh, em, 0, 0);

      if (aptEndDateTime > now) continue;

      apt.status = 'completed';
      await apt.save();

      const doctorName = (apt.doctor as any)?.user?.name || 'الطبيب';
      const patientUser = (apt.patient as any)?.user;

      if (patientUser?.telegramChatId) {
        sendAppointmentCompletedMessage(patientUser.telegramChatId, doctorName, new Date(apt.date));
      }

      if (patientUser?._id) {
        await Notification.create({
          user: patientUser._id,
          title: 'اكتمال الكشف',
          message: `تم اكتمال كشفك مع د. ${doctorName} تلقائياً`,
          type: 'appointment',
          relatedId: apt._id.toString(),
        });
      }

      const doctorUser = (apt.doctor as any)?.user;
      if (doctorUser?._id) {
        await Notification.create({
          user: doctorUser._id,
          title: 'اكتمال كشف',
          message: `تم اكتمال كشف المريض ${patientUser?.name || ''} تلقائياً`,
          type: 'appointment',
          relatedId: apt._id.toString(),
        });
      }
    }
  } catch (error) {
    logger.error('[AutoComplete] error', { message: error instanceof Error ? error.message : String(error) });
  }
}

export async function checkAndSendReminders(): Promise<void> {
  try {
    const now = new Date();
    const in24h = new Date(now.getTime() + 24 * 60 * 60 * 1000);
    in24h.setHours(23, 59, 59, 999);

    const startOfToday = new Date(now);
    startOfToday.setHours(0, 0, 0, 0);

    const upcoming = await Appointment.find({
      status: { $in: ['pending', 'confirmed'] },
      date: { $gte: startOfToday, $lte: in24h },
    })
      .populate({ path: 'patient', populate: { path: 'user', select: 'name email phone telegramChatId' } })
      .populate({ path: 'doctor', populate: { path: 'user', select: 'name' } });

    for (const apt of upcoming) {
      const aptDateTime = new Date(apt.date);
      const [h, m] = apt.startTime.split(':').map(Number);
      aptDateTime.setHours(h, m, 0, 0);

      const diffMs = aptDateTime.getTime() - now.getTime();
      const diffHours = diffMs / (1000 * 60 * 60);
      const formattedDate = formatArabicDate(apt.date);
      const patientUser = (apt.patient as any)?.user;
      const doctorUser = (apt.doctor as any)?.user;

      if (!patientUser) continue;

      const doctorName = doctorUser?.name || 'الطبيب';
      const patientPhone = patientUser.phone || '';
      const tgChatId = patientUser.telegramChatId;
      const time12h = formatTime12h(apt.startTime);

      let shouldSave = false;

      // 24-hour reminder
      if (diffHours > 23 && diffHours < 25 && !apt.reminded24h) {
        const waMsg = `${HOSPITAL_NAME_AR}:\nتذكير بموعدك مع د. ${doctorName}\n📅 ${formattedDate}\n⏰ ${time12h}\n\nيرجى الالتزام بالموعد.`;
        if (patientPhone) await sendWhatsAppMessage(patientPhone, waMsg);
        if (tgChatId) await sendTelegramMessage(tgChatId, buildReminderMessage(doctorName, formattedDate, time12h, apt.queueNumber));
        await Notification.create({
          user: patientUser._id,
          title: 'تذكير بموعدك',
          message: `تذكير: موعدك مع د. ${doctorName} يوم ${formattedDate} الساعة ${time12h}`,
          type: 'reminder',
          relatedId: apt._id.toString(),
        });
        apt.reminded24h = true;
        shouldSave = true;
      }

      // 2-hour reminder
      if (diffHours > 1.8 && diffHours < 2.2 && !apt.reminded2h) {
        const waMsg = `${HOSPITAL_NAME_AR}:\nموعدك مع د. ${doctorName} بعد ساعتين\n⏰ ${time12h}\n📍 رقم دورك: ${apt.queueNumber || '--'}\n\nنتمنى لك زيارة موفقة.`;
        if (patientPhone) await sendWhatsAppMessage(patientPhone, waMsg);
        if (tgChatId) {
          const tgMsg = [
            `⏰ <b>موعدك بعد ساعتين!</b>`,
            ``,
            `👨‍⚕️ <b>الطبيب:</b> د. ${doctorName}`,
            `📅 <b>التاريخ:</b> ${formattedDate}`,
            `🕐 <b>الوقت:</b> ${time12h}`,
            apt.queueNumber ? `📌 <b>رقم دورك:</b> ${apt.queueNumber}` : '',
          ].filter(Boolean).join('\n');
          await sendTelegramMessage(tgChatId, tgMsg);
        }
        await Notification.create({
          user: patientUser._id,
          title: 'تذكير باقتراب الموعد',
          message: `موعدك مع د. ${doctorName} بعد ساعتين (${time12h}). رقم دورك: ${apt.queueNumber || '--'}`,
          type: 'reminder',
          relatedId: apt._id.toString(),
        });
        apt.reminded2h = true;
        shouldSave = true;
      }

      // 1-hour reminder
      if (diffHours > 0.8 && diffHours < 1.2 && !apt.reminded1h) {
        const waMsg = `${HOSPITAL_NAME_AR}:\nموعدك مع د. ${doctorName} بعد ساعة!\n⏰ ${time12h}\n🎯 رقم دورك في الكشف: ${apt.queueNumber || '--'}\n\nيرجى التواجد في الموعد.`;
        if (patientPhone) await sendWhatsAppMessage(patientPhone, waMsg);
        if (tgChatId) {
          const tgMsg = [
            `🚨 <b>موعدك بعد ساعة!</b>`,
            ``,
            `👨‍⚕️ <b>الطبيب:</b> د. ${doctorName}`,
            `📅 <b>التاريخ:</b> ${formattedDate}`,
            `🕐 <b>الوقت:</b> ${time12h}`,
            apt.queueNumber ? `📌 <b>رقم دورك:</b> ${apt.queueNumber}` : '',
            ``,
            `يرجى التواجد في الموعد.`,
          ].filter(Boolean).join('\n');
          await sendTelegramMessage(tgChatId, tgMsg);
        }
        await Notification.create({
          user: patientUser._id,
          title: 'تذكير باقتراب الموعد',
          message: `موعدك مع د. ${doctorName} بعد ساعة (${time12h}). رقم دورك: ${apt.queueNumber || '--'}`,
          type: 'reminder',
          relatedId: apt._id.toString(),
        });
        apt.reminded1h = true;
        shouldSave = true;
      }

      if (shouldSave) {
        await apt.save();
      }
    }
  } catch (error) {
    logger.error('[ReminderScheduler] error', { message: error instanceof Error ? error.message : String(error) });
  }
}

let intervalId: NodeJS.Timeout | null = null;

export function startReminderScheduler(): void {
  logger.info('[ReminderScheduler] started (checking every 60s)');
  autoCompletePastAppointments();
  checkAndSendReminders();
  intervalId = setInterval(() => {
    autoCompletePastAppointments();
    checkAndSendReminders();
  }, 60 * 1000);
}

export function stopReminderScheduler(): void {
  if (intervalId) {
    clearInterval(intervalId);
    intervalId = null;
  }
}
