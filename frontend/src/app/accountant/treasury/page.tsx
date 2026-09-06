'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import TreasuryDashboard from '@/components/treasury/TreasuryDashboard';
import { Wallet } from 'lucide-react';

export default function TreasuryDashboardPage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'admin', 'accountant', 'cashier']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><Wallet className="h-6 w-6 text-primary" /> لوحة الخزينة</h1>
          <p className="text-muted-foreground mt-1 text-sm">نظرة عامة على الحسابات الخزنية والحركات المالية</p>
        </div>
        <TreasuryDashboard />
      </div>
    </DashboardLayout>
  );
}
