'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import OvertimeManager from '@/components/hr/OvertimeManager';
import { TimerReset } from 'lucide-react';

export default function AdminHrOvertimePage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'admin']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><TimerReset className="h-6 w-6 text-primary" /> سجل العمل الإضافي</h1>
          <p className="text-muted-foreground mt-1 text-sm">إدارة طلبات العمل الإضافي واعتمادها وربطها باحتساب الرواتب</p>
        </div>
        <OvertimeManager />
      </div>
    </DashboardLayout>
  );
}
