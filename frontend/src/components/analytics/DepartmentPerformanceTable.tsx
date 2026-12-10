'use client';

import { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { analyticsApi } from '@/lib/api';
import { analyticsBody, performanceRows } from '@/lib/analyticsPayload';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';
import { useAppSelector } from '@/hooks/redux';
import toast from 'react-hot-toast';

interface DepartmentPerformance {
  _id?: string;
  name?: string;
  department?: string;
  branch?: string;
  branchName?: string;
  appointments?: number;
  visits?: number;
  patients?: number;
  services?: number;
  revenue?: number;
  expenses?: number;
  netIncome?: number;
}

interface DepartmentPerformanceTableProps {
  data?: DepartmentPerformance[];
}

export default function DepartmentPerformanceTable({ data: propData }: DepartmentPerformanceTableProps) {
  const user = useAppSelector((s) => s.auth.user);
  const [data, setData] = useState<DepartmentPerformance[]>(propData || []);
  const [loading, setLoading] = useState(!propData);

  useEffect(() => {
    if (propData) {
      setData(propData);
      setLoading(false);
      return;
    }
    if (!hasPermission(user?.permissions, PERMISSIONS.ANALYTICS_VIEW)) {
      toast.error('ليس لديك صلاحية عرض التحليلات');
      return;
    }
    fetchData();
  }, [user, propData]);

  const fetchData = async () => {
    setLoading(true);
    try {
      const res = await analyticsApi.getDepartments();
      setData(performanceRows(analyticsBody(res), 'department') as unknown as DepartmentPerformance[]);
    } catch {
      toast.error('فشل في تحميل بيانات الأقسام');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-sm font-medium">أداء الأقسام</CardTitle>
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
                  <th className="text-right py-3 px-3 font-medium text-muted-foreground">القسم</th>
                  <th className="text-right py-3 px-3 font-medium text-muted-foreground">الفرع</th>
                  <th className="text-right py-3 px-3 font-medium text-muted-foreground">المواعيد</th>
                  <th className="text-right py-3 px-3 font-medium text-muted-foreground">الزيارات</th>
                  <th className="text-right py-3 px-3 font-medium text-muted-foreground">المرضى</th>
                  <th className="text-right py-3 px-3 font-medium text-muted-foreground">الخدمات</th>
                </tr>
              </thead>
              <tbody>
                {data.map((dept) => (
                  <tr key={dept._id} className="border-b border-border/30 hover:bg-muted/50">
                    <td className="py-2 px-3 font-medium">{dept.name}</td>
                    <td className="py-2 px-3">
                      <Badge variant="info">{dept.branchName || dept.branch || '-'}</Badge>
                    </td>
                    <td className="py-2 px-3">{dept.appointments}</td>
                    <td className="py-2 px-3">{dept.visits}</td>
                    <td className="py-2 px-3">{dept.patients}</td>
                    <td className="py-2 px-3">{dept.services}</td>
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
