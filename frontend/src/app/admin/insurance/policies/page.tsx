'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import InsurancePolicyManager from '@/components/insurance/InsurancePolicyManager';
import { CreditCard } from 'lucide-react';

export default function InsurancePoliciesPage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'insurance_officer', 'receptionist']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><CreditCard className="h-6 w-6 text-primary" /> Ø¨ÙˆÙ„ÙŠØµØ§Øª Ø§Ù„ØªØ£Ù…ÙŠÙ†</h1>
          <p className="text-muted-foreground mt-1 text-sm">Ø¥Ø¯Ø§Ø±Ø© Ø¨ÙˆÙ„ÙŠØµØ§Øª Ø§Ù„ØªØ£Ù…ÙŠÙ† Ù„Ù„Ù…Ø±Ø¶Ù‰</p>
        </div>
        <InsurancePolicyManager />
      </div>
    </DashboardLayout>
  );
}
