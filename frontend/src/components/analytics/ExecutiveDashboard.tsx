'use client';

import { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { analyticsApi } from '@/lib/api';
import { analyticsBody, executiveData, performanceRows } from '@/lib/analyticsPayload';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';
import { useAppSelector } from '@/hooks/redux';
import toast from 'react-hot-toast';
import KpiCard from './KpiCard';
import TrendChart from './TrendChart';
import DoctorPerformanceTable from './DoctorPerformanceTable';
import DepartmentPerformanceTable from './DepartmentPerformanceTable';
import PeriodComparison from './PeriodComparison';
import AnalyticsFilters from './AnalyticsFilters';
import {
  Users, Calendar, DollarSign, TrendingUp, CreditCard,
  Receipt, Wallet, FileText
} from 'lucide-react';

interface ExecutiveData {
  totalPatients: number;
  totalAppointments: number;
  grossRevenue: number;
  collectedAmount: number;
  outstandingReceivables: number;
  totalExpenses: number;
  netIncome: number;
  insuranceClaimsTotal: number;
  revenueTrend: Array<{ date: string; value: number }>;
  patientTrend: Array<{ date: string; value: number }>;
  topDoctors: Array<{
    _id: string;
    name: string;
    department: string;
    appointments: number;
    completed: number;
    revenue: number;
  }>;
  topDepartments: Array<{
    _id: string;
    name: string;
    appointments: number;
    visits: number;
    revenue: number;
  }>;
  periodComparison?: {
    current: Record<string, number>;
    previous: Record<string, number>;
    change: Record<string, number | null>;
  };
}

export default function ExecutiveDashboard() {
  const user = useAppSelector((s) => s.auth.user);
  const [data, setData] = useState<ExecutiveData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!hasPermission(user?.permissions, PERMISSIONS.ANALYTICS_VIEW)) {
      toast.error('ليس لديك صلاحية عرض التحليلات');
      return;
    }
    fetchData();
  }, [user]);

  const fetchData = async (filters?: Record<string, string>) => {
    setLoading(true);
    try {
      const res = await analyticsApi.getExecutive(filters);
      const exec = executiveData(analyticsBody(res)) as unknown as ExecutiveData;
      setData(exec);

      /* The executive endpoint carries no per-doctor or per-department rows, so
         the two tables at the bottom of the page rendered their headers with
         nothing under them. Fill them from the performance endpoints, which
         these roles can already read. */
      if (!exec.topDoctors?.length || !exec.topDepartments?.length) {
        const [doctors, departments] = await Promise.all([
          exec.topDoctors?.length ? Promise.resolve(null) : analyticsApi.getDoctors(filters).catch(() => null),
          exec.topDepartments?.length ? Promise.resolve(null) : analyticsApi.getDepartments(filters).catch(() => null),
        ]);
        setData((prev) => prev && {
          ...prev,
          topDoctors: prev.topDoctors?.length
            ? prev.topDoctors
            : ((doctors ? performanceRows(analyticsBody(doctors), 'doctor') : []) as unknown as ExecutiveData['topDoctors']),
          topDepartments: prev.topDepartments?.length
            ? prev.topDepartments
            : ((departments ? performanceRows(analyticsBody(departments), 'department') : []) as unknown as ExecutiveData['topDepartments']),
        });
      }
    } catch {
      toast.error('فشل في تحميل البيانات');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <AnalyticsFilters onChange={(f) => fetchData(f)} showBranch showDepartment />

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          title="إجمالي المرضى"
          value={data?.totalPatients ?? 0}
          icon={<Users className="h-5 w-5" />}
          loading={loading}
        />
        <KpiCard
          title="إجمالي المواعيد"
          value={data?.totalAppointments ?? 0}
          icon={<Calendar className="h-5 w-5" />}
          loading={loading}
        />
        <KpiCard
          title="الإيرادات الإجمالية"
          value={data?.grossRevenue ?? 0}
          prefix="$"
          icon={<DollarSign className="h-5 w-5" />}
          loading={loading}
        />
        <KpiCard
          title="المبالغ المحصلة"
          value={data?.collectedAmount ?? 0}
          prefix="$"
          icon={<TrendingUp className="h-5 w-5" />}
          loading={loading}
        />
        <KpiCard
          title="المبالغ المستحقة"
          value={data?.outstandingReceivables ?? 0}
          prefix="$"
          icon={<CreditCard className="h-5 w-5" />}
          loading={loading}
        />
        <KpiCard
          title="إجمالي المصروفات"
          value={data?.totalExpenses ?? 0}
          prefix="$"
          icon={<Receipt className="h-5 w-5" />}
          loading={loading}
        />
        <KpiCard
          title="صافي الدخل"
          value={data?.netIncome ?? 0}
          prefix="$"
          icon={<Wallet className="h-5 w-5" />}
          loading={loading}
        />
        <KpiCard
          title="مطالبات التأمين"
          value={data?.insuranceClaimsTotal ?? 0}
          prefix="$"
          icon={<FileText className="h-5 w-5" />}
          loading={loading}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <TrendChart
          data={data?.revenueTrend || []}
          title="اتجاه الإيرادات"
          color="#3b82f6"
          loading={loading}
        />
        <TrendChart
          data={data?.patientTrend || []}
          title="اتجاه المرضى"
          color="#10b981"
          loading={loading}
        />
      </div>

      {loading ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Card>
            <CardHeader><Skeleton className="h-5 w-40" /></CardHeader>
            <CardContent><Skeleton className="h-48 w-full" /></CardContent>
          </Card>
          <Card>
            <CardHeader><Skeleton className="h-5 w-40" /></CardHeader>
            <CardContent><Skeleton className="h-48 w-full" /></CardContent>
          </Card>
        </div>
      ) : (
        <>
          <DoctorPerformanceTable data={data?.topDoctors} />
          <DepartmentPerformanceTable data={data?.topDepartments} />
        </>
      )}

      {data?.periodComparison && (
        <PeriodComparison
          current={data.periodComparison.current}
          previous={data.periodComparison.previous}
          change={data.periodComparison.change}
        />
      )}
    </div>
  );
}
