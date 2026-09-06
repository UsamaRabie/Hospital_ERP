'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import TransfersManager from '@/components/inpatient/TransfersManager';
import { ArrowLeftRight } from 'lucide-react';

export default function InpatientTransfersPage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'receptionist', 'nurse', 'doctor']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><ArrowLeftRight className="h-6 w-6 text-primary" /> ØªØ­ÙˆÙŠÙ„Ø§Øª Ø§Ù„Ø£Ø³Ø±Ù‘Ø©</h1>
          <p className="text-muted-foreground mt-1 text-sm">Ø·Ù„Ø¨ ØªØ­ÙˆÙŠÙ„ Ø§Ù„Ù…Ø±ÙŠØ¶ Ø¨ÙŠÙ† Ø§Ù„Ø£Ø³Ø±Ù‘Ø© ÙˆØ§Ø¹ØªÙ…Ø§Ø¯Ù‡ ÙˆØªÙ†ÙÙŠØ°Ù‡</p>
        </div>
        <TransfersManager />
      </div>
    </DashboardLayout>
  );
}
