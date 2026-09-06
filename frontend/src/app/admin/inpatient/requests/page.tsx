'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import AdmissionRequestsManager from '@/components/inpatient/AdmissionRequestsManager';
import { ClipboardList } from 'lucide-react';

export default function InpatientRequestsPage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'receptionist', 'nurse', 'doctor']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><ClipboardList className="h-6 w-6 text-primary" /> Ø·Ù„Ø¨Ø§Øª Ø§Ù„ØªÙ†ÙˆÙŠÙ…</h1>
          <p className="text-muted-foreground mt-1 text-sm">Ø¥Ù†Ø´Ø§Ø¡ Ø·Ù„Ø¨Ø§Øª Ø§Ù„ØªÙ†ÙˆÙŠÙ… ÙˆØ§Ø¹ØªÙ…Ø§Ø¯Ù‡Ø§ ÙˆØ±ÙØ¶Ù‡Ø§ ÙˆØªØ­ÙˆÙŠÙ„Ù‡Ø§ Ù„ØªÙ†ÙˆÙŠÙ… ÙØ¹Ù„ÙŠ</p>
        </div>
        <AdmissionRequestsManager />
      </div>
    </DashboardLayout>
  );
}
