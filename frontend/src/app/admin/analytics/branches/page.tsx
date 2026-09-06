'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import BranchPerformanceTable from '@/components/analytics/BranchPerformanceTable';
import { Building2 } from 'lucide-react';

export default function BranchesPage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'admin', 'accountant']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><Building2 className="h-6 w-6 text-primary" /> أداء الفروع</h1>
          <p className="text-muted-foreground mt-1 text-sm">نظرة عامة على مؤشرات الأداء الرئيسية</p>
        </div>
        <BranchPerformanceTable />
      </div>
    </DashboardLayout>
  );
}
