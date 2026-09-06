'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import EmployeesManager from '@/components/hr/EmployeesManager';
import { Briefcase } from 'lucide-react';

export default function AdminHrPage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'accountant']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><Briefcase className="h-6 w-6 text-primary" /> Ø§Ù„Ù…ÙˆØ§Ø±Ø¯ Ø§Ù„Ø¨Ø´Ø±ÙŠØ© - Ø³Ø¬Ù„ Ø§Ù„Ù…ÙˆØ¸ÙÙŠÙ†</h1>
          <p className="text-muted-foreground mt-1 text-sm">Ø¥Ø¯Ø§Ø±Ø© Ù‡ÙˆÙŠØ§Øª Ø§Ù„ÙØ±ÙŠÙ‚ ÙˆØ§Ù„Ø¹Ù‚ÙˆØ¯ ÙˆØ§Ù„Ù…Ø³Ù…ÙŠØ§Øª Ø§Ù„ÙˆØ¸ÙŠÙÙŠØ©</p>
        </div>
        <EmployeesManager />
      </div>
    </DashboardLayout>
  );
}
