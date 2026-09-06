'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import SchedulesManager from '@/components/hr/SchedulesManager';
import { CalendarClock } from 'lucide-react';

export default function AdminHrSchedulesPage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'admin', 'receptionist']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><CalendarClock className="h-6 w-6 text-primary" /> جداول العمل</h1>
          <p className="text-muted-foreground mt-1 text-sm">الورديات والجداول الأسبوعية والعطلات الرسمية</p>
        </div>
        <SchedulesManager />
      </div>
    </DashboardLayout>
  );
}
