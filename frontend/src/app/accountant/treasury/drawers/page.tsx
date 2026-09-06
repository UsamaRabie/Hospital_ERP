'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import DrawerManager from '@/components/treasury/DrawerManager';
import { Wallet } from 'lucide-react';

export default function DrawersPage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'admin', 'accountant', 'cashier']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><Wallet className="h-6 w-6 text-primary" /> إدارة الخزائن</h1>
          <p className="text-muted-foreground mt-1 text-sm">إدارة الخزائن النقدية و إعداداتها</p>
        </div>
        <DrawerManager />
      </div>
    </DashboardLayout>
  );
}
