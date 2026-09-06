'use client';

import { use } from 'react';
import { DashboardLayout } from '@/components/shared/DashboardLayout';
import OrderWorkArea from '@/components/diagnostics/OrderWorkArea';

export default function DoctorDiagnosticDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return (
    <DashboardLayout allowedRoles={['doctor']}>
      <div className="space-y-6">
        <h1 className="text-2xl font-bold">متابعة طلب الفحص</h1>
        <OrderWorkArea orderId={id} />
      </div>
    </DashboardLayout>
  );
}
