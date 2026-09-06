'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import MovementList from '@/components/treasury/MovementList';
import { Wallet } from 'lucide-react';

export default function MovementsPage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'accountant', 'cashier']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><Wallet className="h-6 w-6 text-primary" /> Ø­Ø±ÙƒØ§Øª Ø§Ù„Ø®Ø²ÙŠÙ†Ø©</h1>
          <p className="text-muted-foreground mt-1 text-sm">Ø¹Ø±Ø¶ ÙˆØªØ³Ø¬ÙŠÙ„ Ø­Ø±ÙƒØ§Øª Ø§Ù„Ø®Ø²ÙŠÙ†Ø© Ø§Ù„Ù†Ù‚Ø¯ÙŠØ©</p>
        </div>
        <MovementList />
      </div>
    </DashboardLayout>
  );
}
