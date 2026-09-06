'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import AttendanceBoard from '@/components/hr/AttendanceBoard';
import { CalendarCheck2 } from 'lucide-react';

export default function AdminHrAttendancePage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'receptionist']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><CalendarCheck2 className="h-6 w-6 text-primary" /> Ø§Ù„Ø­Ø¶ÙˆØ± ÙˆØ§Ù„Ø§Ù†ØµØ±Ø§Ù</h1>
          <p className="text-muted-foreground mt-1 text-sm">Ø³Ø¬Ù„ Ø§Ù„Ø¨ØµÙ…Ø§Øª Ø§Ù„ÙŠÙˆÙ…ÙŠ ÙˆØ§Ù„ØªØ³Ø¬ÙŠÙ„ Ø§Ù„ÙŠØ¯ÙˆÙŠ ÙˆØ·Ù„Ø¨Ø§Øª Ø§Ù„ØªØµØ­ÙŠØ­</p>
        </div>
        <AttendanceBoard />
      </div>
    </DashboardLayout>
  );
}
