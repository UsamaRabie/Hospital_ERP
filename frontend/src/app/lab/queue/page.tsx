'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import OrdersQueueBoard from '@/components/diagnostics/OrdersQueueBoard';
import { FlaskConical } from 'lucide-react';

export default function LabQueuePage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'admin', 'lab_technician']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><FlaskConical className="h-6 w-6 text-primary" /> قائمة انتظار المختبر</h1>
          <p className="text-muted-foreground mt-1 text-sm">استقبال الطلبات، تسجيل العينات، التنفيذ وإدخال النتائج</p>
        </div>
        <OrdersQueueBoard domain="lab" basePath="/lab/orders" />
      </div>
    </DashboardLayout>
  );
}
