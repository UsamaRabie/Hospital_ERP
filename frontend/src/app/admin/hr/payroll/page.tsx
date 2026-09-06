'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import PayrollConsole from '@/components/hr/PayrollConsole';
import { FileSpreadsheet } from 'lucide-react';

export default function AdminHrPayrollPage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'admin', 'accountant']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><FileSpreadsheet className="h-6 w-6 text-primary" /> الرواتب</h1>
          <p className="text-muted-foreground mt-1 text-sm">دورات الاحتساب والاعتماد والصرف - قيود مالية تلقائية</p>
        </div>
        <PayrollConsole />
      </div>
    </DashboardLayout>
  );
}
