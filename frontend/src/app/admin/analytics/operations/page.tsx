'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import DepartmentPerformanceTable from '@/components/analytics/DepartmentPerformanceTable';
import BranchPerformanceTable from '@/components/analytics/BranchPerformanceTable';
import { Settings } from 'lucide-react';

export default function OperationsPage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'admin', 'accountant']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><Settings className="h-6 w-6 text-primary" /> التحليلات التشغيلية</h1>
          <p className="text-muted-foreground mt-1 text-sm">نظرة عامة على مؤشرات الأداء الرئيسية</p>
        </div>
        <DepartmentPerformanceTable />
        <BranchPerformanceTable />
      </div>
    </DashboardLayout>
  );
}
