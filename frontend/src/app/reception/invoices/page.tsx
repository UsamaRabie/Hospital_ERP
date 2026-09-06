'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import InvoicesManager from '@/components/billing/InvoicesManager';
import { FileText } from 'lucide-react';

/* Reception staff create/issue/collect â€” no cancellation (admin-only) */
export default function ReceptionInvoicesPage() {
  return (
    <DashboardLayout allowedRoles={['receptionist', 'nurse', 'hospital_admin']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><FileText className="h-6 w-6 text-primary" /> ÙÙˆØ§ØªÙŠØ± Ø§Ù„Ø§Ø³ØªÙ‚Ø¨Ø§Ù„</h1>
          <p className="text-muted-foreground mt-1 text-sm">Ø¥Ù†Ø´Ø§Ø¡ Ø§Ù„ÙÙˆØ§ØªÙŠØ± ÙˆØ¥ØµØ¯Ø§Ø±Ù‡Ø§ ÙˆØªØ­ØµÙŠÙ„ Ù…Ø¯ÙÙˆØ¹Ø§ØªÙ‡Ø§</p>
        </div>
        <InvoicesManager perms={{ canCreate: true, canIssue: true, canCancel: false, canPay: true }} />
      </div>
    </DashboardLayout>
  );
}
