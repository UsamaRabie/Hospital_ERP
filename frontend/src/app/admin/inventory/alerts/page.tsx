'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import LowStockAlertsBoard from '@/components/inventory/LowStockAlertsBoard';
import { AlertTriangle } from 'lucide-react';

export default function AlertsPage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'admin', 'inventory_manager', 'pharmacist']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><AlertTriangle className="h-6 w-6 text-primary" /> تنبيهات المخزون</h1>
          <p className="text-muted-foreground mt-1 text-sm">العناصر منخفضة المخزون والقربة من الانتهاء</p>
        </div>
        <LowStockAlertsBoard />
      </div>
    </DashboardLayout>
  );
}
