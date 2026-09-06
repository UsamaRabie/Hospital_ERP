'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import DrawerManager from '@/components/treasury/DrawerManager';
import { Wallet } from 'lucide-react';

export default function DrawersPage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'accountant', 'cashier']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><Wallet className="h-6 w-6 text-primary" /> Ø¥Ø¯Ø§Ø±Ø© Ø§Ù„Ø®Ø²Ø§Ø¦Ù†</h1>
          <p className="text-muted-foreground mt-1 text-sm">Ø¥Ø¯Ø§Ø±Ø© Ø§Ù„Ø®Ø²Ø§Ø¦Ù† Ø§Ù„Ù†Ù‚Ø¯ÙŠØ© Ùˆ Ø¥Ø¹Ø¯Ø§Ø¯Ø§ØªÙ‡Ø§</p>
        </div>
        <DrawerManager />
      </div>
    </DashboardLayout>
  );
}
