'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import QuotationManager from '@/components/procurement/QuotationManager';
import { FileCheck } from 'lucide-react';

export default function QuotationsPage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'admin', 'procurement_officer', 'accountant']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><FileCheck className="h-6 w-6 text-primary" /> عروض الأسعار</h1>
          <p className="text-muted-foreground mt-1 text-sm">إدارة ومقارنة عروض الأسعار المقدمة من الموردين</p>
        </div>
        <QuotationManager />
      </div>
    </DashboardLayout>
  );
}
