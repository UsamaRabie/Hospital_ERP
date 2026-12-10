'use client';
import { NUMBER_LOCALE } from '@/lib/format';

import { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { analyticsApi } from '@/lib/api';
import { analyticsBody, performanceRows } from '@/lib/analyticsPayload';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';
import { useAppSelector } from '@/hooks/redux';
import toast from 'react-hot-toast';

interface BranchPerformance {
  _id: string;
  name: string;
  patients: number;
  appointments: number;
  visits: number;
  revenue: number;
  expenses: number;
  netIncome: number;
}

export default function BranchPerformanceTable() {
  const user = useAppSelector((s) => s.auth.user);
  const [data, setData] = useState<BranchPerformance[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!hasPermission(user?.permissions, PERMISSIONS.ANALYTICS_VIEW)) {
      toast.error('ليس لديك صلاحية عرض التحليلات');
      return;
    }
    fetchData();
  }, [user]);

  const fetchData = async () => {
    setLoading(true);
    try {
      const res = await analyticsApi.getBranches();
      setData(performanceRows(analyticsBody(res), 'branch') as unknown as BranchPerformance[]);
    } catch {
      toast.error('فشل في تحميل بيانات الفروع');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-sm font-medium">أداء الفروع</CardTitle>
      </CardHeader>
      <CardContent>
        {loading ? (
          <div className="space-y-3">
            {Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-12 w-full" />)}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border/60">
                  <th className="text-right py-3 px-3 font-medium text-muted-foreground">الفرع</th>
                  <th className="text-right py-3 px-3 font-medium text-muted-foreground">المرضى</th>
                  <th className="text-right py-3 px-3 font-medium text-muted-foreground">المواعيد</th>
                  <th className="text-right py-3 px-3 font-medium text-muted-foreground">الزيارات</th>
                  <th className="text-right py-3 px-3 font-medium text-muted-foreground">الإيرادات</th>
                  <th className="text-right py-3 px-3 font-medium text-muted-foreground">المصروفات</th>
                  <th className="text-right py-3 px-3 font-medium text-muted-foreground">صافي الدخل</th>
                </tr>
              </thead>
              <tbody>
                {data.map((branch) => (
                  <tr key={branch._id} className="border-b border-border/30 hover:bg-muted/50">
                    <td className="py-2 px-3 font-medium">{branch.name}</td>
                    <td className="py-2 px-3">{branch.patients}</td>
                    <td className="py-2 px-3">{branch.appointments}</td>
                    <td className="py-2 px-3">{branch.visits}</td>
                    <td className="py-2 px-3 text-medical font-medium">
                      ${branch.revenue.toLocaleString(NUMBER_LOCALE)}
                    </td>
                    <td className="py-2 px-3 text-destructive font-medium">
                      ${branch.expenses.toLocaleString(NUMBER_LOCALE)}
                    </td>
                    <td className="py-2 px-3 font-medium">
                      <Badge variant={branch.netIncome >= 0 ? 'success' : 'destructive'}>
                        ${branch.netIncome.toLocaleString(NUMBER_LOCALE)}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
