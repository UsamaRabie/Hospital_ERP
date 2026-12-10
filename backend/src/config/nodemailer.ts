import nodemailer, { Transporter } from 'nodemailer';
import { logger } from '../utils/logger';
import { HOSPITAL_NAME } from './branding';

/* SMTP is optional in development and required in production. When it is not
   configured every send attempt is logged as an error with the recipient and
   subject, so a missing mailbox shows up in the logs instead of disappearing. */
const smtpHost = process.env.SMTP_HOST?.trim();
const smtpPort = Number(process.env.SMTP_PORT || 587);
const smtpUser = process.env.SMTP_USER?.trim();
const smtpPass = process.env.SMTP_PASS;
const smtpFrom = process.env.SMTP_FROM?.trim() || smtpUser;
const smtpSecure = String(process.env.SMTP_SECURE || '').toLowerCase() === 'true' || smtpPort === 465;

export const isMailConfigured = (): boolean => Boolean(smtpHost && smtpFrom);

let transporter: Transporter | null = null;

const getTransporter = (): Transporter | null => {
  if (!isMailConfigured()) return null;
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: smtpHost,
      port: smtpPort,
      secure: smtpSecure,
      auth: smtpUser ? { user: smtpUser, pass: smtpPass } : undefined,
    });
  }
  return transporter;
};

/**
 * Sends one HTML email. Returns true when the message was handed to SMTP.
 * Never throws: callers are request handlers, and a mail outage must not turn
 * into a 500 — but it is always logged loudly.
 */
export const sendEmail = async (to: string, subject: string, html: string): Promise<boolean> => {
  const tx = getTransporter();
  if (!tx) {
    logger.error('[MAIL] SMTP is not configured — email NOT sent', {
      to,
      subject,
      hint: 'set SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM',
    });
    return false;
  }
  try {
    await tx.sendMail({ from: `"${HOSPITAL_NAME}" <${smtpFrom}>`, to, subject, html });
    logger.info('[MAIL] sent', { to, subject });
    return true;
  } catch (error) {
    logger.error('[MAIL] send failed', {
      to,
      subject,
      message: error instanceof Error ? error.message : String(error),
    });
    return false;
  }
};

export default getTransporter;
