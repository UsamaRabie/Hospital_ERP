'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import ProcurementDashboard from '@/components/procurement/ProcurementDashboard';
import { BarChart3 } from 'lucide-react';

export default function ProcurementDashboardPage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'procurement_officer', 'accountant']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><BarChart3 className="h-6 w-6 text-primary" /> Ù„ÙˆØ­Ø© Ø§Ù„Ù…Ø´ØªØ±ÙŠØ§Øª</h1>
          <p className="text-muted-foreground mt-1 text-sm">Ù…Ø¤Ø´Ø±Ø§Øª Ø£Ø¯Ø§Ø¡ Ø§Ù„Ù…Ø´ØªØ±ÙŠØ§Øª ÙˆØ§Ù„Ù…ÙŠØ²Ø§Ù†ÙŠØ§Øª</p>
        </div>
        <ProcurementDashboard />
      </div>
    </DashboardLayout>
  );
}
