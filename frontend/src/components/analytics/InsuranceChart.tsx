'use client';
import { NUMBER_LOCALE } from '@/lib/format';

import { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { analyticsApi } from '@/lib/api';
import { analyticsBody, insuranceData } from '@/lib/analyticsPayload';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';
import { useAppSelector } from '@/hooks/redux';
import toast from 'react-hot-toast';
import KpiCard from './KpiCard';
import AnalyticsFilters from './AnalyticsFilters';
import {
  PieChart, Pie, Cell, ResponsiveContainer, Tooltip, Legend
} from 'recharts';
import { FileText, CheckCircle, XCircle, Clock } from 'lucide-react';

const PIE_COLORS = ['#10b981', '#ef4444', '#f59e0b', '#3b82f6'];

interface InsuranceData {
  totalClaims: number;
  approvedClaims: number;
  rejectedClaims: number;
  pendingClaims: number;
  approvalRate: number;
  rejectionRate: number;
  claimsByStatus: Array<{ name: string; value: number }>;
  insurerPerformance: Array<{
    _id: string;
    name: string;
    totalClaims: number;
    approved: number;
    rejected: number;
    pending: number;
    totalAmount: number;
    approvedAmount: number;
  }>;
  totalClaimAmount: number;
  approvedAmount: number;
  pendingAmount: number;
}

export default function InsuranceChart() {
  const user = useAppSelector((s) => s.auth.user);
  const [data, setData] = useState<InsuranceData | null>(null);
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
      const res = await analyticsApi.getInsurance(filters);
      setData(insuranceData(analyticsBody(res)) as unknown as InsuranceData);
    } catch {
      toast.error('فشل في تحميل البيانات');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <AnalyticsFilters onChange={(f) => fetchData(f)} showBranch />

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          title="إجمالي المطالبات"
          value={data?.totalClaims ?? 0}
          icon={<FileText className="h-5 w-5" />}
          loading={loading}
        />
        <KpiCard
          title="المطالبات المقبولة"
          value={data?.approvedClaims ?? 0}
          icon={<CheckCircle className="h-5 w-5" />}
          loading={loading}
        />
        <KpiCard
          title="المطالبات المرفوضة"
          value={data?.rejectedClaims ?? 0}
          icon={<XCircle className="h-5 w-5" />}
          loading={loading}
        />
        <KpiCard
          title="المطالبات قيد الانتظار"
          value={data?.pendingClaims ?? 0}
          icon={<Clock className="h-5 w-5" />}
          loading={loading}
        />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card>
          <CardHeader><CardTitle className="text-sm">نسبة القبول</CardTitle></CardHeader>
          <CardContent>
            {loading ? <Skeleton className="h-8 w-20" /> : (
              <div className="flex items-center gap-2">
                <span className="text-2xl font-bold text-medical">{data?.approvalRate?.toFixed(1) ?? 0}%</span>
                <Badge variant="success">معدل القبول</Badge>
              </div>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="text-sm">نسبة الرفض</CardTitle></CardHeader>
          <CardContent>
            {loading ? <Skeleton className="h-8 w-20" /> : (
              <div className="flex items-center gap-2">
                <span className="text-2xl font-bold text-destructive">{data?.rejectionRate?.toFixed(1) ?? 0}%</span>
                <Badge variant="destructive">معدل الرفض</Badge>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader><CardTitle className="text-sm font-medium">المطالبات حسب الحالة</CardTitle></CardHeader>
          <CardContent>
            {loading ? <Skeleton className="h-64 w-full" /> : (
              !data?.claimsByStatus?.length ? (
                <div className="h-64 flex items-center justify-center text-muted-foreground">لا توجد بيانات</div>
              ) : (
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={data.claimsByStatus}
                        cx="50%"
                        cy="50%"
                        outerRadius={80}
                        dataKey="value"
                        label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}
                      >
                        {data.claimsByStatus.map((_, i) => (
                          <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip />
                      <Legend />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              )
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-sm font-medium">أداء شركات التأمين</CardTitle></CardHeader>
          <CardContent>
            {loading ? (
              <div className="space-y-3">
                {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-10 w-full" />)}
              </div>
            ) : (
              !data?.insurerPerformance?.length ? (
                <div className="h-64 flex items-center justify-center text-muted-foreground">لا توجد بيانات</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-border/60">
                        <th className="text-right py-2 px-3 font-medium text-muted-foreground">الشركة</th>
                        <th className="text-right py-2 px-3 font-medium text-muted-foreground">المطالبات</th>
                        <th className="text-right py-2 px-3 font-medium text-muted-foreground">المقبولة</th>
                        <th className="text-right py-2 px-3 font-medium text-muted-foreground">المرفوضة</th>
                        <th className="text-right py-2 px-3 font-medium text-muted-foreground">المبلغ</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.insurerPerformance.map((insurer) => (
                        <tr key={insurer._id} className="border-b border-border/30 hover:bg-muted/50">
                          <td className="py-2 px-3 font-medium">{insurer.name}</td>
                          <td className="py-2 px-3">{insurer.totalClaims}</td>
                          <td className="py-2 px-3">
                            <Badge variant="success">{insurer.approved}</Badge>
                          </td>
                          <td className="py-2 px-3">
                            <Badge variant="destructive">{insurer.rejected}</Badge>
                          </td>
                          <td className="py-2 px-3">${insurer.totalAmount.toLocaleString(NUMBER_LOCALE)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card>
          <CardHeader><CardTitle className="text-sm">إجمالي مبالغ المطالبات</CardTitle></CardHeader>
          <CardContent>
            {loading ? <Skeleton className="h-8 w-32" /> : (
              <span className="text-2xl font-bold">${(data?.totalClaimAmount ?? 0).toLocaleString(NUMBER_LOCALE)}</span>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="text-sm">المبالغ المقبولة</CardTitle></CardHeader>
          <CardContent>
            {loading ? <Skeleton className="h-8 w-32" /> : (
              <span className="text-2xl font-bold text-medical">${(data?.approvedAmount ?? 0).toLocaleString(NUMBER_LOCALE)}</span>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="text-sm">المبالغ قيد الانتظار</CardTitle></CardHeader>
          <CardContent>
            {loading ? <Skeleton className="h-8 w-32" /> : (
              <span className="text-2xl font-bold text-amber-500">${(data?.pendingAmount ?? 0).toLocaleString(NUMBER_LOCALE)}</span>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
