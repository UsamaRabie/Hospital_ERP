'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import PeriodManager from '@/components/accounting/PeriodManager';
import { Calendar } from 'lucide-react';

export default function PeriodsPage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'admin', 'accountant']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><Calendar className="h-6 w-6 text-primary" /> الفترات المحاسبية</h1>
          <p className="text-muted-foreground mt-1 text-sm">إدارة الفترات المحاسبية وإغلاقها</p>
        </div>
        <PeriodManager />
      </div>
    </DashboardLayout>
  );
}
