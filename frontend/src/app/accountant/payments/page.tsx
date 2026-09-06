'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import PaymentsManager from '@/components/billing/PaymentsManager';
import { Banknote } from 'lucide-react';

export default function AccountantPaymentsPage() {
  return (
    <DashboardLayout allowedRoles={['accountant', 'hospital_admin', 'super_admin']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><Banknote className="h-6 w-6 text-primary" /> المدفوعات المحصلة</h1>
          <p className="text-muted-foreground mt-1 text-sm">كل دفعة هنا مرتبطة بقيد في القيود المالية</p>
        </div>
        <PaymentsManager canReverse />
      </div>
    </DashboardLayout>
  );
}

