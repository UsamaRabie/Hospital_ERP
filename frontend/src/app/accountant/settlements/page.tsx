'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import SettlementManager from '@/components/settlements/SettlementManager';
import { Handshake } from 'lucide-react';

export default function SettlementsPage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'admin', 'accountant']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><Handshake className="h-6 w-6 text-primary" /> تسويات الموردين</h1>
          <p className="text-muted-foreground mt-1 text-sm">إدارة مدفوعات وتسويات الموردين</p>
        </div>
        <SettlementManager />
      </div>
    </DashboardLayout>
  );
}
