'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import TrialBalanceReport from '@/components/accounting/TrialBalanceReport';
import { Scale } from 'lucide-react';

export default function TrialBalancePage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'admin', 'accountant']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><Scale className="h-6 w-6 text-primary" /> ميزان المراجعة</h1>
          <p className="text-muted-foreground mt-1 text-sm">عرض أرصدة جميع الحسابات في تاريخ معين</p>
        </div>
        <TrialBalanceReport />
      </div>
    </DashboardLayout>
  );
}
