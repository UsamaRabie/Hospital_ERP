'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import WarehouseManager from '@/components/inventory/WarehouseManager';
import { Warehouse } from 'lucide-react';

export default function WarehousesPage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'admin', 'inventory_manager']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><Warehouse className="h-6 w-6 text-primary" /> المستودعات</h1>
          <p className="text-muted-foreground mt-1 text-sm">إدارة المستودعات وأحجامها</p>
        </div>
        <WarehouseManager />
      </div>
    </DashboardLayout>
  );
}
