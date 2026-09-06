'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import GoodsReceiptManager from '@/components/inventory/GoodsReceiptManager';
import { PackageCheck } from 'lucide-react';

export default function ReceiptsPage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'admin', 'procurement_officer', 'pharmacist']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><PackageCheck className="h-6 w-6 text-primary" /> استلام البضائع</h1>
          <p className="text-muted-foreground mt-1 text-sm">تسجيل واستلام مشتريات المخزون</p>
        </div>
        <GoodsReceiptManager />
      </div>
    </DashboardLayout>
  );
}
