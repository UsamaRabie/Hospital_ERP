'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import OrdersQueueBoard from '@/components/diagnostics/OrdersQueueBoard';
import { Activity } from 'lucide-react';

export default function AdminDiagnosticsPage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'admin']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><Activity className="h-6 w-6 text-primary" /> إدارة التشخيص</h1>
          <p className="text-muted-foreground mt-1 text-sm">متابعة كاملة لطلبات المختبر والأشعة — الفوترة من صفحة الفواتير</p>
        </div>
        <OrdersQueueBoard domain="all" basePath="/lab/orders" />
      </div>
    </DashboardLayout>
  );
}
