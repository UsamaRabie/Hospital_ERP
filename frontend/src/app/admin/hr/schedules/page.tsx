'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import SchedulesManager from '@/components/hr/SchedulesManager';
import { CalendarClock } from 'lucide-react';

export default function AdminHrSchedulesPage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'receptionist']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><CalendarClock className="h-6 w-6 text-primary" /> Ø¬Ø¯Ø§ÙˆÙ„ Ø§Ù„Ø¹Ù…Ù„</h1>
          <p className="text-muted-foreground mt-1 text-sm">Ø§Ù„ÙˆØ±Ø¯ÙŠØ§Øª ÙˆØ§Ù„Ø¬Ø¯Ø§ÙˆÙ„ Ø§Ù„Ø£Ø³Ø¨ÙˆØ¹ÙŠØ© ÙˆØ§Ù„Ø¹Ø·Ù„Ø§Øª Ø§Ù„Ø±Ø³Ù…ÙŠØ©</p>
        </div>
        <SchedulesManager />
      </div>
    </DashboardLayout>
  );
}
