'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import PaymentsManager from '@/components/billing/PaymentsManager';
import { Banknote } from 'lucide-react';

export default function AccountantPaymentsPage() {
  return (
    <DashboardLayout allowedRoles={['accountant', 'hospital_admin']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><Banknote className="h-6 w-6 text-primary" /> Ø§Ù„Ù…Ø¯ÙÙˆØ¹Ø§Øª Ø§Ù„Ù…Ø­ØµÙ„Ø©</h1>
          <p className="text-muted-foreground mt-1 text-sm">ÙƒÙ„ Ø¯ÙØ¹Ø© Ù‡Ù†Ø§ Ù…Ø±ØªØ¨Ø·Ø© Ø¨Ù‚ÙŠØ¯ ÙÙŠ Ø§Ù„Ù‚ÙŠÙˆØ¯ Ø§Ù„Ù…Ø§Ù„ÙŠØ©</p>
        </div>
        <PaymentsManager canReverse />
      </div>
    </DashboardLayout>
  );
}

