'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import GeneralLedgerReport from '@/components/accounting/GeneralLedgerReport';
import { Book } from 'lucide-react';

export default function GeneralLedgerPage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'admin', 'accountant']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><Book className="h-6 w-6 text-primary" /> دفتر الأستاذ العام</h1>
          <p className="text-muted-foreground mt-1 text-sm">عرض حركات حساب معين مع الرصيد الجاري</p>
        </div>
        <GeneralLedgerReport />
      </div>
    </DashboardLayout>
  );
}
