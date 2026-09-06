'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import RFQManager from '@/components/procurement/RFQManager';
import { FileQuestion } from 'lucide-react';

export default function RFQsPage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'admin', 'procurement_officer', 'accountant']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><FileQuestion className="h-6 w-6 text-primary" /> طلبات عروض الأسعار</h1>
          <p className="text-muted-foreground mt-1 text-sm">إنشاء ومتابعة طلبات عروض الأسعار من الموردين</p>
        </div>
        <RFQManager />
      </div>
    </DashboardLayout>
  );
}
