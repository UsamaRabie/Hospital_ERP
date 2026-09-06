'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import AccountsReceivableReport from '@/components/accounting/AccountsReceivableReport';
import { UserCheck } from 'lucide-react';

export default function AccountsReceivablePage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'accountant']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><UserCheck className="h-6 w-6 text-primary" /> Ø­Ø³Ø§Ø¨Ø§Øª Ø§Ù„Ù…Ø¯ÙŠÙ†ÙŠÙ†</h1>
          <p className="text-muted-foreground mt-1 text-sm">Ø§Ù„Ù…Ø¨Ø§Ù„Øº Ø§Ù„Ù…Ø³ØªØ­Ù‚Ø© Ù…Ù† Ø§Ù„Ù…Ø±Ø¶Ù‰ ÙˆØ´Ø±ÙƒØ§Øª Ø§Ù„ØªØ£Ù…ÙŠÙ†</p>
        </div>
        <AccountsReceivableReport />
      </div>
    </DashboardLayout>
  );
}
