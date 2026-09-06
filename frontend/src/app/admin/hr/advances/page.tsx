'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import AdvancesManager from '@/components/hr/AdvancesManager';
import { HandCoins } from 'lucide-react';

export default function AdminHrAdvancesPage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'admin']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><HandCoins className="h-6 w-6 text-primary" /> السلف والاقتطاعات</h1>
          <p className="text-muted-foreground mt-1 text-sm">إدارة سلف الموظفين واعتمادها وخصم الأقساط من الرواتب</p>
        </div>
        <AdvancesManager />
      </div>
    </DashboardLayout>
  );
}
