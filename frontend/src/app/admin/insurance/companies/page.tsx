'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import InsuranceCompanyManager from '@/components/insurance/InsuranceCompanyManager';
import { Building2 } from 'lucide-react';

export default function InsuranceCompaniesPage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'insurance_officer']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><Building2 className="h-6 w-6 text-primary" /> Ø´Ø±ÙƒØ§Øª Ø§Ù„ØªØ£Ù…ÙŠÙ†</h1>
          <p className="text-muted-foreground mt-1 text-sm">Ø¥Ø¯Ø§Ø±Ø© Ø´Ø±ÙƒØ§Øª Ø§Ù„ØªØ£Ù…ÙŠÙ† ÙˆØ§Ù„ØªÙˆØ§ØµÙ„ Ù…Ø¹Ù‡Ø§</p>
        </div>
        <InsuranceCompanyManager />
      </div>
    </DashboardLayout>
  );
}
