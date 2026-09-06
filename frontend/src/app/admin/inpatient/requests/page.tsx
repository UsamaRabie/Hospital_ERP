'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import AdmissionRequestsManager from '@/components/inpatient/AdmissionRequestsManager';
import { ClipboardList } from 'lucide-react';

export default function InpatientRequestsPage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'admin', 'receptionist', 'nurse', 'doctor']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><ClipboardList className="h-6 w-6 text-primary" /> طلبات التنويم</h1>
          <p className="text-muted-foreground mt-1 text-sm">إنشاء طلبات التنويم واعتمادها ورفضها وتحويلها لتنويم فعلي</p>
        </div>
        <AdmissionRequestsManager />
      </div>
    </DashboardLayout>
  );
}
