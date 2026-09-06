'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import PurchaseRequestManager from '@/components/inventory/PurchaseRequestManager';
import { ClipboardList } from 'lucide-react';

export default function RequestsPage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'admin', 'procurement_officer']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><ClipboardList className="h-6 w-6 text-primary" /> طلبات الشراء</h1>
          <p className="text-muted-foreground mt-1 text-sm">إنشاء ومتابعة طلبات الشراء</p>
        </div>
        <PurchaseRequestManager />
      </div>
    </DashboardLayout>
  );
}
