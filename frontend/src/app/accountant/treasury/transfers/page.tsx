'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import TransferManager from '@/components/treasury/TransferManager';
import { ArrowRightLeft } from 'lucide-react';

export default function TransfersPage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'accountant']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><ArrowRightLeft className="h-6 w-6 text-primary" /> Ø§Ù„ØªØ­ÙˆÙŠÙ„Ø§Øª Ø§Ù„Ø®Ø²Ù†ÙŠØ©</h1>
          <p className="text-muted-foreground mt-1 text-sm">Ø¥Ø¯Ø§Ø±Ø© Ø§Ù„ØªØ­ÙˆÙŠÙ„Ø§Øª Ø¨ÙŠÙ† Ø§Ù„Ø­Ø³Ø§Ø¨Ø§Øª Ø§Ù„Ø®Ø²Ù†ÙŠØ©</p>
        </div>
        <TransferManager />
      </div>
    </DashboardLayout>
  );
}
