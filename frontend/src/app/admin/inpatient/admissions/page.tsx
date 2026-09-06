'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import AdmissionsManager from '@/components/inpatient/AdmissionsManager';
import { BedDouble } from 'lucide-react';

export default function InpatientAdmissionsPage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'admin', 'receptionist', 'nurse', 'doctor', 'accountant']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><BedDouble className="h-6 w-6 text-primary" /> التنويم الحالي</h1>
          <p className="text-muted-foreground mt-1 text-sm">إدارة حالات التنويم: تعيين الأطباء والممرضين والإجازات والإلغاء</p>
        </div>
        <AdmissionsManager />
      </div>
    </DashboardLayout>
  );
}
