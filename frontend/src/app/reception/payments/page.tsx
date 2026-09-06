'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import PaymentsManager from '@/components/billing/PaymentsManager';
import { Banknote } from 'lucide-react';

export default function ReceptionPaymentsPage() {
  return (
    <DashboardLayout allowedRoles={['receptionist', 'nurse', 'hospital_admin']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><Banknote className="h-6 w-6 text-primary" /> Ù…Ø¯ÙÙˆØ¹Ø§Øª Ø§Ù„Ø§Ø³ØªÙ‚Ø¨Ø§Ù„</h1>
          <p className="text-muted-foreground mt-1 text-sm">Ø¢Ø®Ø± Ø§Ù„ØªØ­ØµÙŠÙ„Ø§Øª Ø§Ù„Ù…Ø³Ø¬Ù„Ø© Ù…Ù† Ø§Ù„ÙƒØ§Ø´ÙŠØ±</p>
        </div>
        <PaymentsManager />
      </div>
    </DashboardLayout>
  );
}
