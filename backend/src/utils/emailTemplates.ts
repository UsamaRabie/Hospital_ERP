import { HOSPITAL_NAME, HOSPITAL_NAME_AR } from '../config/branding';

export const appointmentConfirmationEmail = (name: string, doctorName: string, date: string, time: string) => `
<div dir="rtl" style="font-family: 'Cairo', sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; background: #f8fafc;">
  <div style="text-align: center; padding: 20px; background: linear-gradient(135deg, #1e40af, #2563eb); border-radius: 10px; margin-bottom: 20px;">
    <h1 style="color: white; margin: 0; font-size: 24px;">🩺 ${HOSPITAL_NAME_AR}</h1>
    <p style="color: #bfdbfe; margin: 5px 0 0;">نظام إدارة المستشفى</p>
  </div>
  <div style="background: white; padding: 30px; border-radius: 10px; box-shadow: 0 2px 4px rgba(0,0,0,0.1);">
    <h2 style="color: #1e40af; margin-top: 0;">تم تأكيد موعدك ✓</h2>
    <p>أهلاً <strong>${name}</strong>،</p>
    <p>تم تأكيد موعدك مع الدكتور <strong>${doctorName}</strong> بنجاح.</p>
    <div style="background: #eff6ff; padding: 15px; border-radius: 8px; margin: 15px 0;">
      <p style="margin: 5px 0;"><strong>📅 التاريخ:</strong> ${date}</p>
      <p style="margin: 5px 0;"><strong>⏰ الوقت:</strong> ${time}</p>
    </div>
    <p>يرجى الحضور قبل الموعد بـ 15 دقيقة.</p>
    <p style="color: #6b7280; font-size: 14px;">مع تحيات،<br/>فريق ${HOSPITAL_NAME_AR}</p>
  </div>
</div>
`;

export const appointmentReminderEmail = (name: string, doctorName: string, date: string, time: string) => `
<div dir="rtl" style="font-family: 'Cairo', sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; background: #f8fafc;">
  <div style="text-align: center; padding: 20px; background: linear-gradient(135deg, #059669, #10b981); border-radius: 10px; margin-bottom: 20px;">
    <h1 style="color: white; margin: 0; font-size: 24px;">🩺 ${HOSPITAL_NAME_AR}</h1>
    <p style="color: #a7f3d0; margin: 5px 0 0;">تذكير بالموعد</p>
  </div>
  <div style="background: white; padding: 30px; border-radius: 10px; box-shadow: 0 2px 4px rgba(0,0,0,0.1);">
    <h2 style="color: #059669; margin-top: 0;">تذكير بموعدك 🔔</h2>
    <p>أهلاً <strong>${name}</strong>،</p>
    <p>نذكرك بموعدك مع الدكتور <strong>${doctorName}</strong> غداً.</p>
    <div style="background: #ecfdf5; padding: 15px; border-radius: 8px; margin: 15px 0;">
      <p style="margin: 5px 0;"><strong>📅 التاريخ:</strong> ${date}</p>
      <p style="margin: 5px 0;"><strong>⏰ الوقت:</strong> ${time}</p>
    </div>
    <p style="color: #6b7280; font-size: 14px;">مع تحيات،<br/>فريق ${HOSPITAL_NAME_AR}</p>
  </div>
</div>
`;

export const appointmentCancelledEmail = (name: string, doctorName: string, date: string, time: string) => `
<div dir="rtl" style="font-family: 'Cairo', sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; background: #f8fafc;">
  <div style="text-align: center; padding: 20px; background: linear-gradient(135deg, #dc2626, #ef4444); border-radius: 10px; margin-bottom: 20px;">
    <h1 style="color: white; margin: 0; font-size: 24px;">🩺 ${HOSPITAL_NAME_AR}</h1>
    <p style="color: #fca5a5; margin: 5px 0 0;">إلغاء موعد</p>
  </div>
  <div style="background: white; padding: 30px; border-radius: 10px; box-shadow: 0 2px 4px rgba(0,0,0,0.1);">
    <h2 style="color: #dc2626; margin-top: 0;">تم إلغاء الموعد ❌</h2>
    <p>أهلاً <strong>${name}</strong>،</p>
    <p>تم إلغاء موعدك مع الدكتور <strong>${doctorName}</strong>.</p>
    <div style="background: #fef2f2; padding: 15px; border-radius: 8px; margin: 15px 0;">
      <p style="margin: 5px 0;"><strong>📅 التاريخ:</strong> ${date}</p>
      <p style="margin: 5px 0;"><strong>⏰ الوقت:</strong> ${time}</p>
    </div>
    <p>يمكنك حجز موعد جديد في أي وقت.</p>
    <p style="color: #6b7280; font-size: 14px;">مع تحيات،<br/>فريق ${HOSPITAL_NAME_AR}</p>
  </div>
</div>
`;
