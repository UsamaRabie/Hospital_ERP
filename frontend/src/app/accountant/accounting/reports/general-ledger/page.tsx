'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import GeneralLedgerReport from '@/components/accounting/GeneralLedgerReport';
import { Book } from 'lucide-react';

export default function GeneralLedgerPage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'accountant']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><Book className="h-6 w-6 text-primary" /> Ø¯ÙØªØ± Ø§Ù„Ø£Ø³ØªØ§Ø° Ø§Ù„Ø¹Ø§Ù…</h1>
          <p className="text-muted-foreground mt-1 text-sm">Ø¹Ø±Ø¶ Ø­Ø±ÙƒØ§Øª Ø­Ø³Ø§Ø¨ Ù…Ø¹ÙŠÙ† Ù…Ø¹ Ø§Ù„Ø±ØµÙŠØ¯ Ø§Ù„Ø¬Ø§Ø±ÙŠ</p>
        </div>
        <GeneralLedgerReport />
      </div>
    </DashboardLayout>
  );
}
