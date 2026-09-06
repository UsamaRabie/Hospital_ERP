'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import ExpenseManager from '@/components/expenses/ExpenseManager';
import { Wallet } from 'lucide-react';

export default function ExpensesPage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'accountant']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><Wallet className="h-6 w-6 text-primary" /> Ø§Ù„Ù…ØµØ±ÙˆÙØ§Øª</h1>
          <p className="text-muted-foreground mt-1 text-sm">Ø¥Ø¯Ø§Ø±Ø© Ù…ØµØ±ÙˆÙØ§Øª Ø§Ù„Ù…Ø³ØªØ´ÙÙ‰ ÙˆØ³ÙŠØ± Ø§Ù„Ø¹Ù…Ù„</p>
        </div>
        <ExpenseManager />
      </div>
    </DashboardLayout>
  );
}
