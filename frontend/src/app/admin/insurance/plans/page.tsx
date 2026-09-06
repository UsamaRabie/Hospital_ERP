'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import InsurancePlanManager from '@/components/insurance/InsurancePlanManager';
import { FileCheck } from 'lucide-react';

export default function InsurancePlansPage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'insurance_officer']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><FileCheck className="h-6 w-6 text-primary" /> Ø§Ù„Ø®Ø·Ø· Ø§Ù„ØªØ£Ù…ÙŠÙ†ÙŠØ©</h1>
          <p className="text-muted-foreground mt-1 text-sm">Ø¥Ø¯Ø§Ø±Ø© Ø§Ù„Ø®Ø·Ø· Ø§Ù„ØªØ£Ù…ÙŠÙ†ÙŠØ© ÙˆÙ†Ø³Ø¨ Ø§Ù„ØªØºØ·ÙŠØ©</p>
        </div>
        <InsurancePlanManager />
      </div>
    </DashboardLayout>
  );
}
