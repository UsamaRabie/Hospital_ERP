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
    <DashboardLayout allowedRoles={['hospital_admin', 'accountant', 'receptionist', 'doctor', 'nurse', 'lab_technician', 'radiology_technician', 'pharmacist', 'cashier', 'insurance_officer', 'inventory_manager', 'procurement_officer']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><UserRound className="h-6 w-6 text-primary" /> موظفي - خدماتي الذاتية</h1>
          <p className="text-muted-foreground mt-1 text-sm">بصمة الحضور، إجازاتي، وأرصدتي السنوية</p>
        </div>
        {hasHrSelfService ? (
          <MyHrPortal />
        ) : (
          <p className="text-muted-foreground text-sm">خدمات الموارد البشرية الذاتية متاحة لفريق العمل المرتبط بسجل وظيفي.</p>
        )}
      </div>
    </DashboardLayout>
  );
}
