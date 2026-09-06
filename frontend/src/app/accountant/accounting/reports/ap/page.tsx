'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import AccountsPayableReport from '@/components/accounting/AccountsPayableReport';
import { UserX } from 'lucide-react';

export default function AccountsPayablePage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'accountant']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><UserX className="h-6 w-6 text-primary" /> Ø­Ø³Ø§Ø¨Ø§Øª Ø§Ù„Ø¯Ø§Ø¦Ù†ÙŠÙ†</h1>
          <p className="text-muted-foreground mt-1 text-sm">Ø§Ù„Ù…Ø¨Ø§Ù„Øº Ø§Ù„Ù…Ø³ØªØ­Ù‚Ø© Ù„Ù„Ù…ÙˆØ±Ø¯ÙŠÙ†</p>
        </div>
        <AccountsPayableReport />
      </div>
    </DashboardLayout>
  );
}
