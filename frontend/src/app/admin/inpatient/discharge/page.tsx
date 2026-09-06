'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import DischargeManager from '@/components/inpatient/DischargeManager';
import { FileHeart } from 'lucide-react';

export default function InpatientDischargePage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'doctor', 'nurse']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><FileHeart className="h-6 w-6 text-primary" /> Ø®Ø·Ø© ÙˆÙ…Ù„Ø®Øµ Ø§Ù„Ø®Ø±ÙˆØ¬</h1>
          <p className="text-muted-foreground mt-1 text-sm">Ø¥Ø¹Ø¯Ø§Ø¯ Ø®Ø·Ø© Ø§Ù„Ø®Ø±ÙˆØ¬ ÙˆÙƒØªØ§Ø¨Ø© ÙˆØªÙˆÙ‚ÙŠØ¹ Ø§Ù„Ù…Ù„Ø®Øµ ÙˆØªÙ†ÙÙŠØ° Ø§Ù„Ø®Ø±ÙˆØ¬</p>
        </div>
        <DischargeManager />
      </div>
    </DashboardLayout>
  );
}
