'use client';

import { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { analyticsApi } from '@/lib/api';
import { analyticsBody, clinicalData } from '@/lib/analyticsPayload';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';
import { useAppSelector } from '@/hooks/redux';
import toast from 'react-hot-toast';
import KpiCard from './KpiCard';
import TrendChart from './TrendChart';
import AnalyticsFilters from './AnalyticsFilters';
import {
  PieChart, Pie, Cell, BarChart, Bar, XAxis, YAxis, CartesianGrid,
  Tooltip, Legend, ResponsiveContainer
} from 'recharts';
import { Calendar, CheckCircle, XCircle, UserX, Stethoscope } from 'lucide-react';

const PIE_COLORS = ['#10b981', '#ef4444', '#f59e0b', '#3b82f6', '#8b5cf6'];

interface ClinicalData {
  totalAppointments: number;
  completed: number;
  cancelled: number;
  noShow: number;
  totalVisits: number;
  completionRate: number;
  cancellationRate: number;
  noShowRate: number;
  visitsByDepartment: Array<{ name: string; value: number }>;
  visitsByDoctor: Array<{ name: string; value: number }>;
  dailyTrend: Array<{ date: string; value: number }>;
}

export default function ClinicalOverview() {
  const user = useAppSelector((s) => s.auth.user);
  const [data, setData] = useState<ClinicalData | null>(null);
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
      const res = await analyticsApi.getClinical(filters);
      setData(clinicalData(analyticsBody(res)) as unknown as ClinicalData);
    } catch {
      toast.error('فشل في تحميل البيانات');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <AnalyticsFilters onChange={(f) => fetchData(f)} showBranch showDepartment />

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4">
        <KpiCard
          title="إجمالي المواعيد"
          value={data?.totalAppointments ?? 0}
          icon={<Calendar className="h-5 w-5" />}
          loading={loading}
        />
        <KpiCard
          title="المكتملة"
          value={data?.completed ?? 0}
          icon={<CheckCircle className="h-5 w-5" />}
          loading={loading}
        />
        <KpiCard
          title="المغلقة"
          value={data?.cancelled ?? 0}
          icon={<XCircle className="h-5 w-5" />}
          loading={loading}
        />
        <KpiCard
          title="لم يحضر"
          value={data?.noShow ?? 0}
          icon={<UserX className="h-5 w-5" />}
          loading={loading}
        />
        <KpiCard
          title="إجمالي الزيارات"
          value={data?.totalVisits ?? 0}
          icon={<Stethoscope className="h-5 w-5" />}
          loading={loading}
        />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card>
          <CardHeader><CardTitle className="text-sm">نسبة الإنجاز</CardTitle></CardHeader>
          <CardContent>
            {loading ? <Skeleton className="h-8 w-20" /> : (
              <div className="flex items-center gap-2">
                <span className="text-2xl font-bold text-medical">{data?.completionRate?.toFixed(1) ?? 0}%</span>
                <Badge variant="success">معدل الإنجاز</Badge>
              </div>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="text-sm">نسبة الإلغاء</CardTitle></CardHeader>
          <CardContent>
            {loading ? <Skeleton className="h-8 w-20" /> : (
              <div className="flex items-center gap-2">
                <span className="text-2xl font-bold text-destructive">{data?.cancellationRate?.toFixed(1) ?? 0}%</span>
                <Badge variant="destructive">نسبة الإلغاء</Badge>
              </div>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="text-sm">نسبة عدم الحضور</CardTitle></CardHeader>
          <CardContent>
            {loading ? <Skeleton className="h-8 w-20" /> : (
              <div className="flex items-center gap-2">
                <span className="text-2xl font-bold text-amber-500">{data?.noShowRate?.toFixed(1) ?? 0}%</span>
                <Badge variant="warning">لم يحضر</Badge>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader><CardTitle className="text-sm font-medium">الزيارات حسب القسم</CardTitle></CardHeader>
          <CardContent>
            {loading ? <Skeleton className="h-64 w-full" /> : (
              !data?.visitsByDepartment?.length ? (
                <div className="h-64 flex items-center justify-center text-muted-foreground">لا توجد بيانات</div>
              ) : (
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={data.visitsByDepartment}
                        cx="50%"
                        cy="50%"
                        outerRadius={80}
                        dataKey="value"
                        label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}
                      >
                        {data.visitsByDepartment.map((_, i) => (
                          <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              )
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-sm font-medium">الزيارات حسب الطبيب</CardTitle></CardHeader>
          <CardContent>
            {loading ? <Skeleton className="h-64 w-full" /> : (
              !data?.visitsByDoctor?.length ? (
                <div className="h-64 flex items-center justify-center text-muted-foreground">لا توجد بيانات</div>
              ) : (
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.visitsByDoctor}>
                      <CartesianGrid strokeDasharray="3 3" className="stroke-border/40" />
                      <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 12 }} />
                      <Tooltip />
                      <Bar dataKey="value" fill="#3b82f6" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )
            )}
          </CardContent>
        </Card>
      </div>

      <TrendChart
        data={data?.dailyTrend || []}
        title="الاتجاه اليومي للزيارات"
        color="#10b981"
        loading={loading}
      />
    </div>
  );
}
