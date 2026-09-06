'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import AdvancesManager from '@/components/hr/AdvancesManager';
import { HandCoins } from 'lucide-react';

export default function AdminHrAdvancesPage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><HandCoins className="h-6 w-6 text-primary" /> Ø§Ù„Ø³Ù„Ù ÙˆØ§Ù„Ø§Ù‚ØªØ·Ø§Ø¹Ø§Øª</h1>
          <p className="text-muted-foreground mt-1 text-sm">Ø¥Ø¯Ø§Ø±Ø© Ø³Ù„Ù Ø§Ù„Ù…ÙˆØ¸ÙÙŠÙ† ÙˆØ§Ø¹ØªÙ…Ø§Ø¯Ù‡Ø§ ÙˆØ®ØµÙ… Ø§Ù„Ø£Ù‚Ø³Ø§Ø· Ù…Ù† Ø§Ù„Ø±ÙˆØ§ØªØ¨</p>
        </div>
        <AdvancesManager />
      </div>
    </DashboardLayout>
  );
}
