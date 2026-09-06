'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import ExecutiveDashboard from '@/components/analytics/ExecutiveDashboard';
import { BarChart3 } from 'lucide-react';

export default function ExecutivePage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'admin', 'accountant']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><BarChart3 className="h-6 w-6 text-primary" /> لوحة القيادة التنفيذية</h1>
          <p className="text-muted-foreground mt-1 text-sm">نظرة عامة على مؤشرات الأداء الرئيسية</p>
        </div>
        <ExecutiveDashboard />
      </div>
    </DashboardLayout>
  );
}
