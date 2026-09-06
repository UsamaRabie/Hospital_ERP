'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import StockBalanceBoard from '@/components/inventory/StockBalanceBoard';
import { Package } from 'lucide-react';

export default function InventoryPage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'admin', 'inventory_manager', 'pharmacist']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><Package className="h-6 w-6 text-primary" /> إدارة المخزون</h1>
          <p className="text-muted-foreground mt-1 text-sm">عرض وإدارة أرصدة المخزون</p>
        </div>
        <StockBalanceBoard />
      </div>
    </DashboardLayout>
  );
}
