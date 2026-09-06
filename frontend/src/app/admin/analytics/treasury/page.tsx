'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import TreasuryOverview from '@/components/analytics/TreasuryOverview';
import { Wallet } from 'lucide-react';

export default function TreasuryPage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'admin', 'accountant']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><Wallet className="h-6 w-6 text-primary" /> تحليلات الخزينة</h1>
          <p className="text-muted-foreground mt-1 text-sm">نظرة عامة على مؤشرات الأداء الرئيسية</p>
        </div>
        <TreasuryOverview />
      </div>
    </DashboardLayout>
  );
}
