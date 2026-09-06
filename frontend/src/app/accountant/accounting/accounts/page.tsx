'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import ChartOfAccountsManager from '@/components/accounting/ChartOfAccountsManager';
import { BookOpen } from 'lucide-react';

export default function ChartOfAccountsPage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'admin', 'accountant']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><BookOpen className="h-6 w-6 text-primary" /> دليل الحسابات</h1>
          <p className="text-muted-foreground mt-1 text-sm">إدارة شجرة الحسابات المحاسبية</p>
        </div>
        <ChartOfAccountsManager />
      </div>
    </DashboardLayout>
  );
}
