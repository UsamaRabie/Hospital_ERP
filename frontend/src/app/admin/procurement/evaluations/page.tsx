'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import EvaluationManager from '@/components/procurement/EvaluationManager';
import { Star } from 'lucide-react';

export default function EvaluationsPage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'admin', 'procurement_officer', 'accountant']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><Star className="h-6 w-6 text-primary" /> تقييم الموردين</h1>
          <p className="text-muted-foreground mt-1 text-sm">تقييم أداء الموردين بناءً على مقاييس متعددة</p>
        </div>
        <EvaluationManager />
      </div>
    </DashboardLayout>
  );
}
