'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import InpatientAnalytics from '@/components/inpatient/InpatientAnalytics';
import { BarChart3 } from 'lucide-react';

export default function InpatientAnalyticsPage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'admin', 'accountant']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><BarChart3 className="h-6 w-6 text-primary" /> إحصاءات التنويم</h1>
          <p className="text-muted-foreground mt-1 text-sm">الإشغال والتعداد والتنويم والخروج وطول الإقامة</p>
        </div>
        <InpatientAnalytics />
      </div>
    </DashboardLayout>
  );
}
