'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import PurchaseReturnManager from '@/components/procurement/PurchaseReturnManager';
import { PackageX } from 'lucide-react';

export default function ReturnsPage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'admin', 'procurement_officer', 'accountant']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><PackageX className="h-6 w-6 text-primary" /> مرتجعات الشراء</h1>
          <p className="text-muted-foreground mt-1 text-sm">إدارة مرتجعات المشتريات إلى الموردين</p>
        </div>
        <PurchaseReturnManager />
      </div>
    </DashboardLayout>
  );
}
