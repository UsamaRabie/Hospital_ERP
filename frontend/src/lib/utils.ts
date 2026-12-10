import { CURRENCY_LOCALE, LONG_DATE_LOCALE } from '@/lib/format';
import { type ClassValue, clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export const formatArabicDate = (date: string | Date): string => {
  return new Date(date).toLocaleDateString(LONG_DATE_LOCALE, {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
};

export const formatTime12h = (time: string): string => {
  const [h, m] = time.split(':').map(Number);
  const period = h >= 12 ? 'مساءً' : 'صباحاً';
  const hour12 = h === 0 ? 12 : h > 12 ? h - 12 : h;
  return `${hour12}:${String(m).padStart(2, '0')} ${period}`;
};

export const formatPrice = (price: number): string => {
  return new Intl.NumberFormat(CURRENCY_LOCALE, {
    style: 'currency',
    currency: 'SAR',
  }).format(price);
};

export const getInitials = (name: string): string => {
  return name
    .split(' ')
    .map((n) => n[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);
};

export const getDayNameInArabic = (day: string): string => {
  const days: Record<string, string> = {
    sunday: 'الأحد',
    monday: 'الإثنين',
    tuesday: 'الثلاثاء',
    wednesday: 'الأربعاء',
    thursday: 'الخميس',
    friday: 'الجمعة',
    saturday: 'السبت',
  };
  return days[day.toLowerCase()] || day;
};

export const translateStatus = (status: string): string => {
  const statusMap: Record<string, string> = {
    pending: 'قيد الانتظار',
    confirmed: 'مؤكد',
    completed: 'مكتمل',
    cancelled: 'ملغي',
  };
  return statusMap[status] || status;
};

export const translateRelation = (relation?: string): string => {
  const relationMap: Record<string, string> = {
    wife: 'زوجة', husband: 'زوج', son: 'ابن', daughter: 'ابنة',
    mother: 'أم', father: 'أب', sister: 'أخت', brother: 'أخ', other: 'آخر',
  };
  return relation ? relationMap[relation] || relation : '';
};

export const getStatusColor = (status: string): string => {
  const colorMap: Record<string, string> = {
    pending: 'bg-yellow-100 text-yellow-800',
    confirmed: 'bg-primary/10 text-primary',
    completed: 'bg-medical/10 text-medical',
    cancelled: 'bg-error/10 text-error',
  };
  return colorMap[status] || 'bg-gray-100 text-gray-800';
};

export const specialties = [
  { value: 'قلبية', label: 'أمراض القلب' },
  { value: 'جلدية', label: 'الأمراض الجلدية' },
  { value: 'عظام', label: 'جراحة العظام' },
  { value: 'أطفال', label: 'طب الأطفال' },
  { value: 'نساء وتوليد', label: 'النساء والتوليد' },
  { value: 'عيون', label: 'طب العيون' },
  { value: 'أنف وأذن وحنجرة', label: 'الأنف والأذن والحنجرة' },
  { value: 'باطنة', label: 'الأمراض الباطنية' },
  { value: 'نفسية', label: 'الطب النفسي' },
  { value: 'أسنان', label: 'طب الأسنان' },
  { value: 'مسالك بولية', label: 'المسالك البولية' },
  { value: 'مخ وأعصاب', label: 'المخ والأعصاب' },
  { value: 'تغذية', label: 'التغذية العلاجية' },
  { value: 'علاج طبيعي', label: 'العلاج الطبيعي' },
  { value: 'أورام', label: 'الأورام' },
];

export const bloodGroups = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

export const weekDays = [
  { value: 'sunday', label: 'الأحد' },
  { value: 'monday', label: 'الإثنين' },
  { value: 'tuesday', label: 'الثلاثاء' },
  { value: 'wednesday', label: 'الأربعاء' },
  { value: 'thursday', label: 'الخميس' },
  { value: 'friday', label: 'الجمعة' },
  { value: 'saturday', label: 'السبت' },
];
