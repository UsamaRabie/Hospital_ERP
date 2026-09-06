'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import DischargeManager from '@/components/inpatient/DischargeManager';
import { FileHeart } from 'lucide-react';

export default function InpatientDischargePage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'admin', 'doctor', 'nurse']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><FileHeart className="h-6 w-6 text-primary" /> خطة وملخص الخروج</h1>
          <p className="text-muted-foreground mt-1 text-sm">إعداد خطة الخروج وكتابة وتوقيع الملخص وتنفيذ الخروج</p>
        </div>
        <DischargeManager />
      </div>
    </DashboardLayout>
  );
}
