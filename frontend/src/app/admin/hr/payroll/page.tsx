'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import PayrollConsole from '@/components/hr/PayrollConsole';
import { FileSpreadsheet } from 'lucide-react';

export default function AdminHrPayrollPage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'accountant']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><FileSpreadsheet className="h-6 w-6 text-primary" /> Ø§Ù„Ø±ÙˆØ§ØªØ¨</h1>
          <p className="text-muted-foreground mt-1 text-sm">Ø¯ÙˆØ±Ø§Øª Ø§Ù„Ø§Ø­ØªØ³Ø§Ø¨ ÙˆØ§Ù„Ø§Ø¹ØªÙ…Ø§Ø¯ ÙˆØ§Ù„ØµØ±Ù - Ù‚ÙŠÙˆØ¯ Ù…Ø§Ù„ÙŠØ© ØªÙ„Ù‚Ø§Ø¦ÙŠØ©</p>
        </div>
        <PayrollConsole />
      </div>
    </DashboardLayout>
  );
}
