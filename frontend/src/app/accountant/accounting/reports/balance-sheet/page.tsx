'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import BalanceSheetReport from '@/components/accounting/BalanceSheetReport';
import { Landmark } from 'lucide-react';

export default function BalanceSheetPage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'accountant']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><Landmark className="h-6 w-6 text-primary" /> Ø§Ù„Ù…ÙŠØ²Ø§Ù†ÙŠØ© Ø§Ù„Ø¹Ù…ÙˆÙ…ÙŠØ©</h1>
          <p className="text-muted-foreground mt-1 text-sm">Ø§Ù„Ø£ØµÙˆÙ„ = Ø§Ù„Ø®ØµÙˆÙ… + Ø­Ù‚ÙˆÙ‚ Ø§Ù„Ù…Ù„ÙƒÙŠØ©</p>
        </div>
        <BalanceSheetReport />
      </div>
    </DashboardLayout>
  );
}
