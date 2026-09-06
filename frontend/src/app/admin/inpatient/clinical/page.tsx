'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import ClinicalManager from '@/components/inpatient/ClinicalManager';
import { Activity } from 'lucide-react';

export default function InpatientClinicalPage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'admin', 'doctor', 'nurse']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><Activity className="h-6 w-6 text-primary" /> السجل السريري للمرضى المنومين</h1>
          <p className="text-muted-foreground mt-1 text-sm">الجولات والملاحظات التقدمية والعلامات الحيوية وإعطاء الأدوية</p>
        </div>
        <ClinicalManager />
      </div>
    </DashboardLayout>
  );
}
