'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import MyHrPortal from '@/components/hr/MyHrPortal';
import { hasAnyPermission, PERMISSIONS } from '@/lib/permissions';
import { useAppSelector } from '@/hooks/redux';
import { UserRound } from 'lucide-react';

export default function MyHrPage() {
  const user = useAppSelector((s) => s.auth.user);
  const hasHrSelfService = hasAnyPermission(user?.permissions, [PERMISSIONS.HR_LEAVE_REQUEST, PERMISSIONS.HR_ATTENDANCE_VIEW]);

  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'accountant', 'receptionist', 'doctor', 'nurse', 'lab_technician', 'radiology_technician', 'pharmacist']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><UserRound className="h-6 w-6 text-primary" /> Ù…ÙˆØ¸ÙÙŠ - Ø®Ø¯Ù…Ø§ØªÙŠ Ø§Ù„Ø°Ø§ØªÙŠØ©</h1>
          <p className="text-muted-foreground mt-1 text-sm">Ø¨ØµÙ…Ø© Ø§Ù„Ø­Ø¶ÙˆØ±ØŒ Ø¥Ø¬Ø§Ø²Ø§ØªÙŠØŒ ÙˆØ£Ø±ØµØ¯ØªÙŠ Ø§Ù„Ø³Ù†ÙˆÙŠØ©</p>
        </div>
        {hasHrSelfService ? (
          <MyHrPortal />
        ) : (
          <p className="text-muted-foreground text-sm">Ø®Ø¯Ù…Ø§Øª Ø§Ù„Ù…ÙˆØ§Ø±Ø¯ Ø§Ù„Ø¨Ø´Ø±ÙŠØ© Ø§Ù„Ø°Ø§ØªÙŠØ© Ù…ØªØ§Ø­Ø© Ù„ÙØ±ÙŠÙ‚ Ø§Ù„Ø¹Ù…Ù„ Ø§Ù„Ù…Ø±ØªØ¨Ø· Ø¨Ø³Ø¬Ù„ ÙˆØ¸ÙŠÙÙŠ.</p>
        )}
      </div>
    </DashboardLayout>
  );
}
