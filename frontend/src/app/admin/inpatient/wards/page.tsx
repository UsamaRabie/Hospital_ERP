'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import WardManager from '@/components/inpatient/WardManager';
import { Hospital } from 'lucide-react';

export default function InpatientWardsPage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'admin', 'receptionist', 'nurse', 'doctor']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><Hospital className="h-6 w-6 text-primary" /> الأجنحة والغرف والأسرّة</h1>
          <p className="text-muted-foreground mt-1 text-sm">إدارة هيكل التنويم: الأجنحة والغرف والأسرّة وحالة الإشغال</p>
        </div>
        <WardManager />
      </div>
    </DashboardLayout>
  );
}
