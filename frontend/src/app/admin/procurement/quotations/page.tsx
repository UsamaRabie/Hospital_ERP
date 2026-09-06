'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import QuotationManager from '@/components/procurement/QuotationManager';
import { FileCheck } from 'lucide-react';

export default function QuotationsPage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'procurement_officer', 'accountant']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><FileCheck className="h-6 w-6 text-primary" /> Ø¹Ø±ÙˆØ¶ Ø§Ù„Ø£Ø³Ø¹Ø§Ø±</h1>
          <p className="text-muted-foreground mt-1 text-sm">Ø¥Ø¯Ø§Ø±Ø© ÙˆÙ…Ù‚Ø§Ø±Ù†Ø© Ø¹Ø±ÙˆØ¶ Ø§Ù„Ø£Ø³Ø¹Ø§Ø± Ø§Ù„Ù…Ù‚Ø¯Ù…Ø© Ù…Ù† Ø§Ù„Ù…ÙˆØ±Ø¯ÙŠÙ†</p>
        </div>
        <QuotationManager />
      </div>
    </DashboardLayout>
  );
}
