'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { Users, UserCheck, Calendar, DollarSign, Briefcase, TrendingDown } from 'lucide-react';
import { DashboardLayout } from '@/components/shared/DashboardLayout';
import { StatCard } from '@/components/shared/StatCard';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { dashboardApi } from '@/lib/api';
import { useAppSelector } from '@/hooks/redux';
import { normalizeRole, hasAnyPermission, PERMISSIONS } from '@/lib/permissions';
import { formatPrice } from '@/lib/utils';

interface AdminDashboard {
  role: string;
  finance?: {
    todayRevenue: number;
    monthRevenue: number;
    monthExpenses: number;
    netThisMonth: number;
    unpaidSalaries: { count: number; total: number };
  };
  operations: {
    todayAppointments: number;
    totalPatients: number;
    monthNewPatients: number;
    activeDoctors: number;
    awayDoctors: number;
    activeEmployees: number;
  };
}

export default function AdminDashboardPage() {
  const user = useAppSelector((s) => s.auth.user);
  const canSeeFinance = hasAnyPermission(user?.permissions, [PERMISSIONS.FINANCE_VIEW]);
  const [summary, setSummary] = useState<AdminDashboard | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    dashboardApi.getSummary()
      .then((res) => setSummary(res.data.dashboard))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  return (
    <DashboardLayout allowedRoles={['hospital_admin']}>
      <div className="space-y-8">
        <div>
          <h1 className="text-3xl font-bold">لوحة إدارة المستشفى</h1>
          <p className="text-muted-foreground mt-1">نظرة عامة على أداء المستشفى اليوم</p>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">{[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-32 rounded-xl" />)}</div>
        ) : (
          <>
            {/* Finance cards — only for roles with finance.view */}
            {canSeeFinance && summary?.finance && (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                <StatCard title="إيرادات اليوم" value={formatPrice(summary.finance.todayRevenue)} icon={<DollarSign className="h-6 w-6" />} />
                <StatCard title="إيرادات الشهر" value={formatPrice(summary.finance.monthRevenue)} icon={<TrendingDown className="h-6 w-6" />} />
                <StatCard title="مصروفات الشهر" value={formatPrice(summary.finance.monthExpenses)} icon={<TrendingDown className="h-6 w-6" />} />
                <StatCard title="صافي الشهر" value={formatPrice(summary.finance.netThisMonth)} icon={<DollarSign className="h-6 w-6" />} />
              </div>
            )}

            {/* Operations */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4">
              <StatCard title="مواعيد اليوم" value={summary?.operations.todayAppointments ?? 0} icon={<Calendar className="h-6 w-6" />} />
              <StatCard title="إجمالي المرضى" value={summary?.operations.totalPatients ?? 0} icon={<Users className="h-6 w-6" />} />
              <StatCard title="مرضى جدد (الشهر)" value={summary?.operations.monthNewPatients ?? 0} icon={<UserCheck className="h-6 w-6" />} />
              <StatCard title="أطباء نشطون" value={summary?.operations.activeDoctors ?? 0} icon={<UserCheck className="h-6 w-6" />} />
              <StatCard title="موظفون نشطون" value={summary?.operations.activeEmployees ?? 0} icon={<Briefcase className="h-6 w-6" />} />
            </div>

            {(summary?.operations.awayDoctors ?? 0) > 0 && (
              <Link href="/admin/doctors">
                <Card><CardContent className="p-4 text-sm text-muted-foreground">
                  ⛑️ {summary!.operations.awayDoctors} طبيب في إجازة أو موقوف حالياً — مراجعة من صفحة الأطباء
                </CardContent></Card>
              </Link>
            )}
          </>
        )}
      </div>
    </DashboardLayout>
  );
}
