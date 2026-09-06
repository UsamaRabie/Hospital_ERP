'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import InvoicesManager from '@/components/billing/InvoicesManager';
import { FileText } from 'lucide-react';

/* Hospital admin: full billing powers incl. cancellation of issued invoices */
export default function AdminInvoicesPage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><FileText className="h-6 w-6 text-primary" /> Ø§Ù„ÙÙˆØ§ØªÙŠØ±</h1>
          <p className="text-muted-foreground mt-1 text-sm">ÙƒÙ„ ÙÙˆØ§ØªÙŠØ± Ø§Ù„Ù…Ù†Ø´Ø£Ø© â€” Ø¥Ù†Ø´Ø§Ø¡ ÙˆØ¥ØµØ¯Ø§Ø± ÙˆØªØ­ØµÙŠÙ„ ÙˆØ¥Ù„ØºØ§Ø¡</p>
        </div>
        <InvoicesManager perms={{ canCreate: true, canIssue: true, canCancel: true, canPay: true, canReverse: true }} />
      </div>
    </DashboardLayout>
  );
}
