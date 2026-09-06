'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import ClaimsBoard from '@/components/insurance/ClaimsBoard';
import { FileText } from 'lucide-react';

export default function InsuranceClaimsPage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'admin', 'insurance_officer', 'accountant']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><FileText className="h-6 w-6 text-primary" /> المطالبات التأمينية</h1>
          <p className="text-muted-foreground mt-1 text-sm">إدارة مطالبات التأمين ومتابعتها</p>
        </div>
        <ClaimsBoard />
      </div>
    </DashboardLayout>
  );
}
