'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import DailyCloseManager from '@/components/treasury/DailyCloseManager';
import { CalendarCheck } from 'lucide-react';

export default function DailyClosePage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'accountant']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><CalendarCheck className="h-6 w-6 text-primary" /> Ø§Ù„Ø¥ØºÙ„Ø§Ù‚ Ø§Ù„ÙŠÙˆÙ…ÙŠ</h1>
          <p className="text-muted-foreground mt-1 text-sm">Ø¥ØºÙ„Ø§Ù‚ Ø§Ù„Ø­Ø³Ø§Ø¨Ø§Øª Ø§Ù„ÙŠÙˆÙ…ÙŠØ© ÙˆÙ…Ø±Ø§Ø¬Ø¹Ø© Ø§Ù„Ø­Ø±ÙƒØ§Øª Ø§Ù„Ù…Ø§Ù„ÙŠØ©</p>
        </div>
        <DailyCloseManager />
      </div>
    </DashboardLayout>
  );
}
