'use client';

import { use } from 'react';
import { DashboardLayout } from '@/components/shared/DashboardLayout';
import OrderWorkArea from '@/components/diagnostics/OrderWorkArea';

export default function RadiologyOrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'radiology_technician', 'doctor']}>
      <div className="space-y-6">
        <h1 className="text-2xl font-bold">ØªÙØ§ØµÙŠÙ„ Ø·Ù„Ø¨ Ø§Ù„Ø£Ø´Ø¹Ø©</h1>
        <OrderWorkArea orderId={id} />
      </div>
    </DashboardLayout>
  );
}
