'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import TreasuryDashboard from '@/components/treasury/TreasuryDashboard';
import { Wallet } from 'lucide-react';

export default function TreasuryDashboardPage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'accountant', 'cashier']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><Wallet className="h-6 w-6 text-primary" /> Ù„ÙˆØ­Ø© Ø§Ù„Ø®Ø²ÙŠÙ†Ø©</h1>
          <p className="text-muted-foreground mt-1 text-sm">Ù†Ø¸Ø±Ø© Ø¹Ø§Ù…Ø© Ø¹Ù„Ù‰ Ø§Ù„Ø­Ø³Ø§Ø¨Ø§Øª Ø§Ù„Ø®Ø²Ù†ÙŠØ© ÙˆØ§Ù„Ø­Ø±ÙƒØ§Øª Ø§Ù„Ù…Ø§Ù„ÙŠØ©</p>
        </div>
        <TreasuryDashboard />
      </div>
    </DashboardLayout>
  );
}
