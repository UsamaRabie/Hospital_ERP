'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import JournalManager from '@/components/accounting/JournalManager';
import { FileText } from 'lucide-react';

export default function JournalsPage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'admin', 'accountant']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><FileText className="h-6 w-6 text-primary" /> القيود اليومية</h1>
          <p className="text-muted-foreground mt-1 text-sm">إدارة وعرض القيود اليومية المحاسبية</p>
        </div>
        <JournalManager />
      </div>
    </DashboardLayout>
  );
}
