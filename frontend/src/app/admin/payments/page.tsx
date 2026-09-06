'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import PaymentsManager from '@/components/billing/PaymentsManager';
import { Banknote } from 'lucide-react';

export default function AdminPaymentsPage() {
  return (
    <DashboardLayout allowedRoles={['super_admin', 'hospital_admin']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><Banknote className="h-6 w-6 text-primary" /> المدفوعات</h1>
          <p className="text-muted-foreground mt-1 text-sm">سجل كل المبالغ المحصلة فعلياً</p>
        </div>
        <PaymentsManager canReverse />
      </div>
    </DashboardLayout>
  );
}

