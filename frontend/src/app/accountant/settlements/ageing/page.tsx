'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import PayableAgeing from '@/components/settlements/PayableAgeing';
import { Clock } from 'lucide-react';

export default function PayableAgeingPage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'accountant']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><Clock className="h-6 w-6 text-primary" /> Ø£Ø¹Ù…Ø§Ø± Ø§Ù„Ø¯ÙŠÙˆÙ†</h1>
          <p className="text-muted-foreground mt-1 text-sm">ØªÙ‚Ø±ÙŠØ± Ø£Ø¹Ù…Ø§Ø± Ø¯ÙŠÙˆÙ† Ø§Ù„Ù…ÙˆØ±Ø¯ÙŠÙ† Ø§Ù„Ù…Ø¹Ù„Ù‚Ø©</p>
        </div>
        <PayableAgeing />
      </div>
    </DashboardLayout>
  );
}
