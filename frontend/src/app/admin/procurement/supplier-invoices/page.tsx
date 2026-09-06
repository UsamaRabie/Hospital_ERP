'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import SupplierInvoiceManager from '@/components/procurement/SupplierInvoiceManager';
import { FileText } from 'lucide-react';

export default function SupplierInvoicesPage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'admin', 'procurement_officer', 'accountant']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><FileText className="h-6 w-6 text-primary" /> فواتير الموردين</h1>
          <p className="text-muted-foreground mt-1 text-sm">إدارة فواتير الموردين ومطابقتها</p>
        </div>
        <SupplierInvoiceManager />
      </div>
    </DashboardLayout>
  );
}
