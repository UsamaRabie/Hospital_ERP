'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import LeaveRequestsBoard from '@/components/hr/LeaveRequestsBoard';
import { CalendarOff } from 'lucide-react';

export default function AdminHrLeavesPage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'admin', 'accountant']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><CalendarOff className="h-6 w-6 text-primary" /> إجازات الفريق</h1>
          <p className="text-muted-foreground mt-1 text-sm">طلبات الإجازة والأرصدة السنوية لكل الموظفين</p>
        </div>
        <LeaveRequestsBoard />
      </div>
    </DashboardLayout>
  );
}
