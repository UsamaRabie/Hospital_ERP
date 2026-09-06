'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import BedBoard from '@/components/inpatient/BedBoard';
import { BedDouble } from 'lucide-react';

export default function InpatientBedsPage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'admin', 'receptionist', 'nurse', 'doctor', 'accountant']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><BedDouble className="h-6 w-6 text-primary" /> لوحة توفر الأسرّة</h1>
          <p className="text-muted-foreground mt-1 text-sm">متابعة الإشغال والتوفر الفوري للأسرّة حسب الجناح</p>
        </div>
        <BedBoard />
      </div>
    </DashboardLayout>
  );
}
