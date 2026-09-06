'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import SupplierManager from '@/components/inventory/SupplierManager';
import { Truck } from 'lucide-react';

export default function SuppliersPage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'admin', 'procurement_officer', 'accountant']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><Truck className="h-6 w-6 text-primary" /> الموردون</h1>
          <p className="text-muted-foreground mt-1 text-sm">إدارة الموردين والتقييم</p>
        </div>
        <SupplierManager />
      </div>
    </DashboardLayout>
  );
}
