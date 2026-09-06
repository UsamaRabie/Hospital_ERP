'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import TreasuryOverview from '@/components/analytics/TreasuryOverview';
import { Wallet } from 'lucide-react';

export default function TreasuryPage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'accountant']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><Wallet className="h-6 w-6 text-primary" /> ØªØ­Ù„ÙŠÙ„Ø§Øª Ø§Ù„Ø®Ø²ÙŠÙ†Ø©</h1>
          <p className="text-muted-foreground mt-1 text-sm">Ù†Ø¸Ø±Ø© Ø¹Ø§Ù…Ø© Ø¹Ù„Ù‰ Ù…Ø¤Ø´Ø±Ø§Øª Ø§Ù„Ø£Ø¯Ø§Ø¡ Ø§Ù„Ø±Ø¦ÙŠØ³ÙŠØ©</p>
        </div>
        <TreasuryOverview />
      </div>
    </DashboardLayout>
  );
}
