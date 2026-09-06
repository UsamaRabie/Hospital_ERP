'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import WardManager from '@/components/inpatient/WardManager';
import { Hospital } from 'lucide-react';

export default function InpatientWardsPage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'receptionist', 'nurse', 'doctor']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><Hospital className="h-6 w-6 text-primary" /> Ø§Ù„Ø£Ø¬Ù†Ø­Ø© ÙˆØ§Ù„ØºØ±Ù ÙˆØ§Ù„Ø£Ø³Ø±Ù‘Ø©</h1>
          <p className="text-muted-foreground mt-1 text-sm">Ø¥Ø¯Ø§Ø±Ø© Ù‡ÙŠÙƒÙ„ Ø§Ù„ØªÙ†ÙˆÙŠÙ…: Ø§Ù„Ø£Ø¬Ù†Ø­Ø© ÙˆØ§Ù„ØºØ±Ù ÙˆØ§Ù„Ø£Ø³Ø±Ù‘Ø© ÙˆØ­Ø§Ù„Ø© Ø§Ù„Ø¥Ø´ØºØ§Ù„</p>
        </div>
        <WardManager />
      </div>
    </DashboardLayout>
  );
}
