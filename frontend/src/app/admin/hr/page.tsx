'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import EmployeesManager from '@/components/hr/EmployeesManager';
import { Briefcase } from 'lucide-react';

export default function AdminHrPage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'admin', 'accountant']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><Briefcase className="h-6 w-6 text-primary" /> الموارد البشرية - سجل الموظفين</h1>
          <p className="text-muted-foreground mt-1 text-sm">إدارة هويات الفريق والعقود والمسميات الوظيفية</p>
        </div>
        <EmployeesManager />
      </div>
    </DashboardLayout>
  );
}
