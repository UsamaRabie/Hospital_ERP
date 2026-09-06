'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import SessionManager from '@/components/treasury/SessionManager';
import { Wallet } from 'lucide-react';

export default function SessionsPage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'accountant', 'cashier']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><Wallet className="h-6 w-6 text-primary" /> Ø¬Ù„Ø³Ø§Øª Ø§Ù„Ø®Ø²ÙŠÙ†Ø©</h1>
          <p className="text-muted-foreground mt-1 text-sm">ÙØªØ­ ÙˆØ¥ØºÙ„Ø§Ù‚ Ø¬Ù„Ø³Ø§Øª Ø§Ù„Ø®Ø²ÙŠÙ†Ø© Ù„Ù„Ù…Ø­Ø§Ø³Ø¨ÙŠÙ†</p>
        </div>
        <SessionManager />
      </div>
    </DashboardLayout>
  );
}
