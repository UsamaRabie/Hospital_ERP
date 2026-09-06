'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import OvertimeManager from '@/components/hr/OvertimeManager';
import { TimerReset } from 'lucide-react';

export default function AdminHrOvertimePage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><TimerReset className="h-6 w-6 text-primary" /> Ø³Ø¬Ù„ Ø§Ù„Ø¹Ù…Ù„ Ø§Ù„Ø¥Ø¶Ø§ÙÙŠ</h1>
          <p className="text-muted-foreground mt-1 text-sm">Ø¥Ø¯Ø§Ø±Ø© Ø·Ù„Ø¨Ø§Øª Ø§Ù„Ø¹Ù…Ù„ Ø§Ù„Ø¥Ø¶Ø§ÙÙŠ ÙˆØ§Ø¹ØªÙ…Ø§Ø¯Ù‡Ø§ ÙˆØ±Ø¨Ø·Ù‡Ø§ Ø¨Ø§Ø­ØªØ³Ø§Ø¨ Ø§Ù„Ø±ÙˆØ§ØªØ¨</p>
        </div>
        <OvertimeManager />
      </div>
    </DashboardLayout>
  );
}
