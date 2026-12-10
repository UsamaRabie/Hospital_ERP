'use client';

import { useParams } from 'next/navigation';
import { DashboardLayout } from '@/components/shared/DashboardLayout';
import OrderWorkArea from '@/components/diagnostics/OrderWorkArea';

export default function RadiologyOrderDetailPage() {
  /* Next 14 hands a client page its params as a plain object; use(params)
     threw on it, so the page crashed before the role guard could redirect. */
  const { id } = useParams<{ id: string }>();
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'radiology_technician', 'doctor']}>
      <div className="space-y-6">
        <h1 className="text-2xl font-bold">تفاصيل طلب الأشعة</h1>
        <OrderWorkArea orderId={id} />
      </div>
    </DashboardLayout>
  );
}
