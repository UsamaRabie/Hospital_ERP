'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import OrdersQueueBoard from '@/components/diagnostics/OrdersQueueBoard';
import { ScanLine } from 'lucide-react';

export default function RadiologyQueuePage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'admin', 'radiology_technician']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><ScanLine className="h-6 w-6 text-primary" /> قائمة انتظار الأشعة</h1>
          <p className="text-muted-foreground mt-1 text-sm">استقبال الطلبات، التنفيذ، وكتابة التقارير الإشعاعية</p>
        </div>
        <OrdersQueueBoard domain="radiology" basePath="/radiology/orders" />
      </div>
    </DashboardLayout>
  );
}
