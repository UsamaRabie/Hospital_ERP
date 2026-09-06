'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import BudgetManager from '@/components/procurement/BudgetManager';
import { Wallet } from 'lucide-react';

export default function BudgetsPage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'procurement_officer', 'accountant']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><Wallet className="h-6 w-6 text-primary" /> Ù…ÙŠØ²Ø§Ù†ÙŠØ§Øª Ø§Ù„Ù…Ø´ØªØ±ÙŠØ§Øª</h1>
          <p className="text-muted-foreground mt-1 text-sm">Ø¥Ø¯Ø§Ø±Ø© Ù…ÙŠØ²Ø§Ù†ÙŠØ§Øª Ø§Ù„Ù…Ø´ØªØ±ÙŠØ§Øª Ø§Ù„Ø³Ù†ÙˆÙŠØ©</p>
        </div>
        <BudgetManager />
      </div>
    </DashboardLayout>
  );
}
