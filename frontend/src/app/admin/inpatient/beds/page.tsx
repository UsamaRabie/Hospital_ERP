'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import BedBoard from '@/components/inpatient/BedBoard';
import { BedDouble } from 'lucide-react';

export default function InpatientBedsPage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'receptionist', 'nurse', 'doctor', 'accountant']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><BedDouble className="h-6 w-6 text-primary" /> Ù„ÙˆØ­Ø© ØªÙˆÙØ± Ø§Ù„Ø£Ø³Ø±Ù‘Ø©</h1>
          <p className="text-muted-foreground mt-1 text-sm">Ù…ØªØ§Ø¨Ø¹Ø© Ø§Ù„Ø¥Ø´ØºØ§Ù„ ÙˆØ§Ù„ØªÙˆÙØ± Ø§Ù„ÙÙˆØ±ÙŠ Ù„Ù„Ø£Ø³Ø±Ù‘Ø© Ø­Ø³Ø¨ Ø§Ù„Ø¬Ù†Ø§Ø­</p>
        </div>
        <BedBoard />
      </div>
    </DashboardLayout>
  );
}
