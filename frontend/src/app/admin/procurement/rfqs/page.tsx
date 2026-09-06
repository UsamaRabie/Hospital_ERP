'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import RFQManager from '@/components/procurement/RFQManager';
import { FileQuestion } from 'lucide-react';

export default function RFQsPage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'procurement_officer', 'accountant']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><FileQuestion className="h-6 w-6 text-primary" /> Ø·Ù„Ø¨Ø§Øª Ø¹Ø±ÙˆØ¶ Ø§Ù„Ø£Ø³Ø¹Ø§Ø±</h1>
          <p className="text-muted-foreground mt-1 text-sm">Ø¥Ù†Ø´Ø§Ø¡ ÙˆÙ…ØªØ§Ø¨Ø¹Ø© Ø·Ù„Ø¨Ø§Øª Ø¹Ø±ÙˆØ¶ Ø§Ù„Ø£Ø³Ø¹Ø§Ø± Ù…Ù† Ø§Ù„Ù…ÙˆØ±Ø¯ÙŠÙ†</p>
        </div>
        <RFQManager />
      </div>
    </DashboardLayout>
  );
}
