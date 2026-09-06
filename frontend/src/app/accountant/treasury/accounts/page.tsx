'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import TreasuryAccountManager from '@/components/treasury/TreasuryAccountManager';
import { Landmark } from 'lucide-react';

export default function TreasuryAccountsPage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'accountant']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><Landmark className="h-6 w-6 text-primary" /> Ø§Ù„Ø­Ø³Ø§Ø¨Ø§Øª Ø§Ù„Ø®Ø²Ù†ÙŠØ©</h1>
          <p className="text-muted-foreground mt-1 text-sm">Ø¥Ø¯Ø§Ø±Ø© Ø­Ø³Ø§Ø¨Ø§Øª Ø§Ù„Ø®Ø²ÙŠÙ†Ø© ÙˆØ§Ù„Ø¨Ù†ÙˆÙƒ</p>
        </div>
        <TreasuryAccountManager />
      </div>
    </DashboardLayout>
  );
}
