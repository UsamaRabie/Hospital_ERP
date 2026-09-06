'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import ClinicalManager from '@/components/inpatient/ClinicalManager';
import { Activity } from 'lucide-react';

export default function InpatientClinicalPage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'doctor', 'nurse']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><Activity className="h-6 w-6 text-primary" /> Ø§Ù„Ø³Ø¬Ù„ Ø§Ù„Ø³Ø±ÙŠØ±ÙŠ Ù„Ù„Ù…Ø±Ø¶Ù‰ Ø§Ù„Ù…Ù†ÙˆÙ…ÙŠÙ†</h1>
          <p className="text-muted-foreground mt-1 text-sm">Ø§Ù„Ø¬ÙˆÙ„Ø§Øª ÙˆØ§Ù„Ù…Ù„Ø§Ø­Ø¸Ø§Øª Ø§Ù„ØªÙ‚Ø¯Ù…ÙŠØ© ÙˆØ§Ù„Ø¹Ù„Ø§Ù…Ø§Øª Ø§Ù„Ø­ÙŠÙˆÙŠØ© ÙˆØ¥Ø¹Ø·Ø§Ø¡ Ø§Ù„Ø£Ø¯ÙˆÙŠØ©</p>
        </div>
        <ClinicalManager />
      </div>
    </DashboardLayout>
  );
}
