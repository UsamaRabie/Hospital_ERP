'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import AdmissionsManager from '@/components/inpatient/AdmissionsManager';
import { BedDouble } from 'lucide-react';

export default function InpatientAdmissionsPage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'receptionist', 'nurse', 'doctor', 'accountant']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><BedDouble className="h-6 w-6 text-primary" /> Ø§Ù„ØªÙ†ÙˆÙŠÙ… Ø§Ù„Ø­Ø§Ù„ÙŠ</h1>
          <p className="text-muted-foreground mt-1 text-sm">Ø¥Ø¯Ø§Ø±Ø© Ø­Ø§Ù„Ø§Øª Ø§Ù„ØªÙ†ÙˆÙŠÙ…: ØªØ¹ÙŠÙŠÙ† Ø§Ù„Ø£Ø·Ø¨Ø§Ø¡ ÙˆØ§Ù„Ù…Ù…Ø±Ø¶ÙŠÙ† ÙˆØ§Ù„Ø¥Ø¬Ø§Ø²Ø§Øª ÙˆØ§Ù„Ø¥Ù„ØºØ§Ø¡</p>
        </div>
        <AdmissionsManager />
      </div>
    </DashboardLayout>
  );
}
