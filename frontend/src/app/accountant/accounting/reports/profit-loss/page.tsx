'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import ProfitLossReport from '@/components/accounting/ProfitLossReport';
import { TrendingUp } from 'lucide-react';

export default function ProfitLossPage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'accountant']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><TrendingUp className="h-6 w-6 text-primary" /> Ù‚Ø§Ø¦Ù…Ø© Ø§Ù„Ø¯Ø®Ù„</h1>
          <p className="text-muted-foreground mt-1 text-sm">Ø§Ù„Ø¥ÙŠØ±Ø§Ø¯Ø§Øª ÙˆØ§Ù„Ù…ØµØ±ÙˆÙØ§Øª ÙˆØµØ§ÙÙŠ Ø§Ù„Ø¯Ø®Ù„</p>
        </div>
        <ProfitLossReport />
      </div>
    </DashboardLayout>
  );
}
