'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import PayrollSettingsManager from '@/components/hr/PayrollSettingsManager';
import { Settings2 } from 'lucide-react';

export default function AdminHrPayrollSettingsPage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><Settings2 className="h-6 w-6 text-primary" /> Ø¥Ø¹Ø¯Ø§Ø¯Ø§Øª Ø§Ù„Ø±ÙˆØ§ØªØ¨</h1>
          <p className="text-muted-foreground mt-1 text-sm">ØªÙƒÙˆÙŠÙ† Ù‚ÙˆØ§Ø¹Ø¯ Ø§Ø­ØªØ³Ø§Ø¨ Ø§Ù„Ø±ÙˆØ§ØªØ¨ ÙˆØ§Ù„Ø¹Ù…Ù„ Ø§Ù„Ø¥Ø¶Ø§ÙÙŠ ÙˆØ§Ù„Ù…Ù†Ø§ÙØ¹</p>
        </div>
        <PayrollSettingsManager />
      </div>
    </DashboardLayout>
  );
}
