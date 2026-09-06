'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import HrAnalyticsDashboard from '@/components/hr/HrAnalyticsDashboard';
import { BarChart3 } from 'lucide-react';

export default function AdminHrAnalyticsPage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'admin']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><BarChart3 className="h-6 w-6 text-primary" /> تحليلات الموارد البشرية</h1>
          <p className="text-muted-foreground mt-1 text-sm">مؤشرات القوى العاملة والحضور والغياب والرواتب والعمل الإضافي والسلف</p>
        </div>
        <HrAnalyticsDashboard />
      </div>
    </DashboardLayout>
  );
}
