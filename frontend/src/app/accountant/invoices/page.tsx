'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import InvoicesManager from '@/components/billing/InvoicesManager';
import { FileText } from 'lucide-react';

/* Accountant: read-only on invoices + full payments ledger visibility */
export default function AccountantInvoicesPage() {
  return (
    <DashboardLayout allowedRoles={['accountant', 'hospital_admin', 'super_admin']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><FileText className="h-6 w-6 text-primary" /> الفواتير</h1>
          <p className="text-muted-foreground mt-1 text-sm">مراجعة الفواتير وحالة التحصيل</p>
        </div>
        <InvoicesManager perms={{ canCreate: false, canIssue: true, canCancel: true, canPay: true, canReverse: true }} />
      </div>
    </DashboardLayout>
  );
}
