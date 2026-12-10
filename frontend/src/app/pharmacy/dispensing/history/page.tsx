'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import DispensingHistory from '@/components/pharmacy/DispensingHistory';
import { History } from 'lucide-react';

export default function PharmacyDispensingHistoryPage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'pharmacist']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <History className="h-6 w-6 text-primary" /> سجل الصرف
          </h1>
          <p className="text-muted-foreground mt-1 text-sm">
            كل عمليات الصرف المسجلة، مع إمكانية إلغاء عملية وإرجاع كمياتها
          </p>
        </div>
        <DispensingHistory />
      </div>
    </DashboardLayout>
  );
}
