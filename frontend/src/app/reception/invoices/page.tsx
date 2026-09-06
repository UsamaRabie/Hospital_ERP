'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import InvoicesManager from '@/components/billing/InvoicesManager';
import { FileText } from 'lucide-react';

/* Reception staff create/issue/collect — no cancellation (admin-only) */
export default function ReceptionInvoicesPage() {
  return (
    <DashboardLayout allowedRoles={['receptionist', 'nurse', 'hospital_admin', 'super_admin']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><FileText className="h-6 w-6 text-primary" /> فواتير الاستقبال</h1>
          <p className="text-muted-foreground mt-1 text-sm">إنشاء الفواتير وإصدارها وتحصيل مدفوعاتها</p>
        </div>
        <InvoicesManager perms={{ canCreate: true, canIssue: true, canCancel: false, canPay: true }} />
      </div>
    </DashboardLayout>
  );
}
