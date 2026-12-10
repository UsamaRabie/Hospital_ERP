import nodemailer from 'nodemailer';
import { logger } from '../utils/logger';
import { HOSPITAL_NAME } from './branding';

const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST,
  port: Number(process.env.SMTP_PORT),
  secure: false,
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
  },
});

export const sendEmail = async (to: string, subject: string, html: string): Promise<void> => {
  try {
    await transporter.sendMail({
      from: `"${HOSPITAL_NAME}" <${process.env.SMTP_USER}>`,
      to,
      subject,
      html,
    });
  } catch (error) {
    logger.error('Email sending failed', { message: error instanceof Error ? error.message : String(error) });
  }
};

export default transporter;
