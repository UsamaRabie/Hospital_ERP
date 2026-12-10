'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import PurchaseOrderManager from '@/components/inventory/PurchaseOrderManager';
import { FileText } from 'lucide-react';

export default function OrdersPage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'procurement_officer', 'accountant']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><FileText className="h-6 w-6 text-primary" /> أوامر الشراء</h1>
          <p className="text-muted-foreground mt-1 text-sm">إدارة أوامر الشراء والاستلام</p>
        </div>
        <PurchaseOrderManager />
      </div>
    </DashboardLayout>
  );
}
