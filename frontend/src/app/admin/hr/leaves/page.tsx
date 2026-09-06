'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import LeaveRequestsBoard from '@/components/hr/LeaveRequestsBoard';
import { CalendarOff } from 'lucide-react';

export default function AdminHrLeavesPage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'accountant']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><CalendarOff className="h-6 w-6 text-primary" /> Ø¥Ø¬Ø§Ø²Ø§Øª Ø§Ù„ÙØ±ÙŠÙ‚</h1>
          <p className="text-muted-foreground mt-1 text-sm">Ø·Ù„Ø¨Ø§Øª Ø§Ù„Ø¥Ø¬Ø§Ø²Ø© ÙˆØ§Ù„Ø£Ø±ØµØ¯Ø© Ø§Ù„Ø³Ù†ÙˆÙŠØ© Ù„ÙƒÙ„ Ø§Ù„Ù…ÙˆØ¸ÙÙŠÙ†</p>
        </div>
        <LeaveRequestsBoard />
      </div>
    </DashboardLayout>
  );
}
