'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import HrAnalyticsDashboard from '@/components/hr/HrAnalyticsDashboard';
import { BarChart3 } from 'lucide-react';

export default function AdminHrAnalyticsPage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><BarChart3 className="h-6 w-6 text-primary" /> ØªØ­Ù„ÙŠÙ„Ø§Øª Ø§Ù„Ù…ÙˆØ§Ø±Ø¯ Ø§Ù„Ø¨Ø´Ø±ÙŠØ©</h1>
          <p className="text-muted-foreground mt-1 text-sm">Ù…Ø¤Ø´Ø±Ø§Øª Ø§Ù„Ù‚ÙˆÙ‰ Ø§Ù„Ø¹Ø§Ù…Ù„Ø© ÙˆØ§Ù„Ø­Ø¶ÙˆØ± ÙˆØ§Ù„ØºÙŠØ§Ø¨ ÙˆØ§Ù„Ø±ÙˆØ§ØªØ¨ ÙˆØ§Ù„Ø¹Ù…Ù„ Ø§Ù„Ø¥Ø¶Ø§ÙÙŠ ÙˆØ§Ù„Ø³Ù„Ù</p>
        </div>
        <HrAnalyticsDashboard />
      </div>
    </DashboardLayout>
  );
}
