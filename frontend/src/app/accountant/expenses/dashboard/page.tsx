'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import ExpenseDashboard from '@/components/expenses/ExpenseDashboard';
import { Wallet } from 'lucide-react';

export default function ExpenseDashboardPage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'accountant']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><Wallet className="h-6 w-6 text-primary" /> Ù„ÙˆØ­Ø© Ø§Ù„Ù…ØµØ±ÙˆÙØ§Øª</h1>
          <p className="text-muted-foreground mt-1 text-sm">Ù†Ø¸Ø±Ø© Ø¹Ø§Ù…Ø© Ø¹Ù„Ù‰ Ø­Ø§Ù„Ø© Ø§Ù„Ù…ØµØ±ÙˆÙØ§Øª ÙˆØ§Ù„Ø¥Ù†ÙØ§Ù‚</p>
        </div>
        <ExpenseDashboard />
      </div>
    </DashboardLayout>
  );
}
