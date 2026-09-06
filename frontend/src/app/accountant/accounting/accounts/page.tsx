'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import ChartOfAccountsManager from '@/components/accounting/ChartOfAccountsManager';
import { BookOpen } from 'lucide-react';

export default function ChartOfAccountsPage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'accountant']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><BookOpen className="h-6 w-6 text-primary" /> Ø¯Ù„ÙŠÙ„ Ø§Ù„Ø­Ø³Ø§Ø¨Ø§Øª</h1>
          <p className="text-muted-foreground mt-1 text-sm">Ø¥Ø¯Ø§Ø±Ø© Ø´Ø¬Ø±Ø© Ø§Ù„Ø­Ø³Ø§Ø¨Ø§Øª Ø§Ù„Ù…Ø­Ø§Ø³Ø¨ÙŠØ©</p>
        </div>
        <ChartOfAccountsManager />
      </div>
    </DashboardLayout>
  );
}
