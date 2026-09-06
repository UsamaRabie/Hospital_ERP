'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import AccountsReceivableReport from '@/components/accounting/AccountsReceivableReport';
import { UserCheck } from 'lucide-react';

export default function AccountsReceivablePage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'admin', 'accountant']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><UserCheck className="h-6 w-6 text-primary" /> حسابات المدينين</h1>
          <p className="text-muted-foreground mt-1 text-sm">المبالغ المستحقة من المرضى وشركات التأمين</p>
        </div>
        <AccountsReceivableReport />
      </div>
    </DashboardLayout>
  );
}
