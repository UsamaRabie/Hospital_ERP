'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import DailyCloseManager from '@/components/treasury/DailyCloseManager';
import { CalendarCheck } from 'lucide-react';

export default function DailyClosePage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'admin', 'accountant']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><CalendarCheck className="h-6 w-6 text-primary" /> الإغلاق اليومي</h1>
          <p className="text-muted-foreground mt-1 text-sm">إغلاق الحسابات اليومية ومراجعة الحركات المالية</p>
        </div>
        <DailyCloseManager />
      </div>
    </DashboardLayout>
  );
}
