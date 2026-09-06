'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import ProcurementDashboard from '@/components/procurement/ProcurementDashboard';
import { BarChart3 } from 'lucide-react';

export default function ProcurementDashboardPage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'admin', 'procurement_officer', 'accountant']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><BarChart3 className="h-6 w-6 text-primary" /> لوحة المشتريات</h1>
          <p className="text-muted-foreground mt-1 text-sm">مؤشرات أداء المشتريات والميزانيات</p>
        </div>
        <ProcurementDashboard />
      </div>
    </DashboardLayout>
  );
}
