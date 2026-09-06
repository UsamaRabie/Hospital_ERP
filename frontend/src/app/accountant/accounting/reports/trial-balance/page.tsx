'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import TrialBalanceReport from '@/components/accounting/TrialBalanceReport';
import { Scale } from 'lucide-react';

export default function TrialBalancePage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'accountant']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><Scale className="h-6 w-6 text-primary" /> Ù…ÙŠØ²Ø§Ù† Ø§Ù„Ù…Ø±Ø§Ø¬Ø¹Ø©</h1>
          <p className="text-muted-foreground mt-1 text-sm">Ø¹Ø±Ø¶ Ø£Ø±ØµØ¯Ø© Ø¬Ù…ÙŠØ¹ Ø§Ù„Ø­Ø³Ø§Ø¨Ø§Øª ÙÙŠ ØªØ§Ø±ÙŠØ® Ù…Ø¹ÙŠÙ†</p>
        </div>
        <TrialBalanceReport />
      </div>
    </DashboardLayout>
  );
}
