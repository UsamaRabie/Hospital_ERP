'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import AttendanceBoard from '@/components/hr/AttendanceBoard';
import { CalendarCheck2 } from 'lucide-react';

export default function AdminHrAttendancePage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'admin', 'receptionist']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><CalendarCheck2 className="h-6 w-6 text-primary" /> الحضور والانصراف</h1>
          <p className="text-muted-foreground mt-1 text-sm">سجل البصمات اليومي والتسجيل اليدوي وطلبات التصحيح</p>
        </div>
        <AttendanceBoard />
      </div>
    </DashboardLayout>
  );
}
