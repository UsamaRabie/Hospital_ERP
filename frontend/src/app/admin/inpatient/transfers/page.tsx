'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import TransfersManager from '@/components/inpatient/TransfersManager';
import { ArrowLeftRight } from 'lucide-react';

export default function InpatientTransfersPage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'admin', 'receptionist', 'nurse', 'doctor']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><ArrowLeftRight className="h-6 w-6 text-primary" /> تحويلات الأسرّة</h1>
          <p className="text-muted-foreground mt-1 text-sm">طلب تحويل المريض بين الأسرّة واعتماده وتنفيذه</p>
        </div>
        <TransfersManager />
      </div>
    </DashboardLayout>
  );
}
