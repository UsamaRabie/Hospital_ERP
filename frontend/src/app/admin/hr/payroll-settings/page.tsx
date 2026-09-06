'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import PayrollSettingsManager from '@/components/hr/PayrollSettingsManager';
import { Settings2 } from 'lucide-react';

export default function AdminHrPayrollSettingsPage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'admin']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><Settings2 className="h-6 w-6 text-primary" /> إعدادات الرواتب</h1>
          <p className="text-muted-foreground mt-1 text-sm">تكوين قواعد احتساب الرواتب والعمل الإضافي والمنافع</p>
        </div>
        <PayrollSettingsManager />
      </div>
    </DashboardLayout>
  );
}
