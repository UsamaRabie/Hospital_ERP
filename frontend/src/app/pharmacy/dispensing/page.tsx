'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import DispensingQueue from '@/components/pharmacy/DispensingQueue';
import { Pill } from 'lucide-react';

export default function PharmacyDispensingPage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'pharmacist']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <Pill className="h-6 w-6 text-primary" /> صرف الروشتات
          </h1>
          <p className="text-muted-foreground mt-1 text-sm">
            الروشتات الصادرة من الأطباء، وصرفها مع خصم مخزون الصيدلية
          </p>
        </div>
        <DispensingQueue />
      </div>
    </DashboardLayout>
  );
}
