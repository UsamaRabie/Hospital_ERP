'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import AccountsPayableReport from '@/components/accounting/AccountsPayableReport';
import { UserX } from 'lucide-react';

export default function AccountsPayablePage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'admin', 'accountant']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><UserX className="h-6 w-6 text-primary" /> حسابات الدائنين</h1>
          <p className="text-muted-foreground mt-1 text-sm">المبالغ المستحقة للموردين</p>
        </div>
        <AccountsPayableReport />
      </div>
    </DashboardLayout>
  );
}
