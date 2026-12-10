'use client';

import { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { analyticsApi } from '@/lib/api';
import { analyticsBody, patientsData } from '@/lib/analyticsPayload';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';
import { useAppSelector } from '@/hooks/redux';
import toast from 'react-hot-toast';
import KpiCard from './KpiCard';
import TrendChart from './TrendChart';
import AnalyticsFilters from './AnalyticsFilters';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer
} from 'recharts';
import { Users, UserPlus, UserCheck } from 'lucide-react';

interface PatientData {
  totalPatients: number;
  newPatients: number;
  returningPatients: number;
  dailyTrend: Array<{ date: string; value: number }>;
  patientsByBranch: Array<{ name: string; value: number }>;
}

export default function PatientTrendChart() {
  const user = useAppSelector((s) => s.auth.user);
  const [data, setData] = useState<PatientData | null>(null);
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
      const res = await analyticsApi.getPatients(filters);
      setData(patientsData(analyticsBody(res)) as unknown as PatientData);
    } catch {
      toast.error('فشل في تحميل بيانات المرضى');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <AnalyticsFilters onChange={(f) => fetchData(f)} showBranch />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <KpiCard
          title="إجمالي المرضى"
          value={data?.totalPatients ?? 0}
          icon={<Users className="h-5 w-5" />}
          loading={loading}
        />
        <KpiCard
          title="المرضى الجدد"
          value={data?.newPatients ?? 0}
          icon={<UserPlus className="h-5 w-5" />}
          loading={loading}
        />
        <KpiCard
          title="المرضى العائدون"
          value={data?.returningPatients ?? 0}
          icon={<UserCheck className="h-5 w-5" />}
          loading={loading}
        />
      </div>

      <TrendChart
        data={data?.dailyTrend || []}
        title="الاتجاه اليومي للمرضى"
        color="#3b82f6"
        loading={loading}
      />

      <Card>
        <CardHeader><CardTitle className="text-sm font-medium">المرضى حسب الفرع</CardTitle></CardHeader>
        <CardContent>
          {loading ? <Skeleton className="h-64 w-full" /> : (
            !data?.patientsByBranch?.length ? (
              <div className="h-64 flex items-center justify-center text-muted-foreground">لا توجد بيانات</div>
            ) : (
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.patientsByBranch}>
                    <CartesianGrid strokeDasharray="3 3" className="stroke-border/40" />
                    <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 12 }} />
                    <Tooltip />
                    <Legend />
                    <Bar dataKey="value" name="المرضى" fill="#8b5cf6" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )
          )}
        </CardContent>
      </Card>
    </div>
  );
}
