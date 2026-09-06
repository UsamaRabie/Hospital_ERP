'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import InsurancePolicyManager from '@/components/insurance/InsurancePolicyManager';
import { CreditCard } from 'lucide-react';

export default function InsurancePoliciesPage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'admin', 'insurance_officer', 'receptionist']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><CreditCard className="h-6 w-6 text-primary" /> بوليصات التأمين</h1>
          <p className="text-muted-foreground mt-1 text-sm">إدارة بوليصات التأمين للمرضى</p>
        </div>
        <InsurancePolicyManager />
      </div>
    </DashboardLayout>
  );
}
