'use client';
import { NUMBER_LOCALE } from '@/lib/format';

import { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { analyticsApi } from '@/lib/api';
import { analyticsBody, expensesData } from '@/lib/analyticsPayload';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';
import { useAppSelector } from '@/hooks/redux';
import toast from 'react-hot-toast';
import TrendChart from './TrendChart';
import AnalyticsFilters from './AnalyticsFilters';
import {
  PieChart, Pie, Cell, ResponsiveContainer, Tooltip, Legend
} from 'recharts';
import { DollarSign, Clock, CheckCircle } from 'lucide-react';

const PIE_COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899'];

interface ExpenseData {
  totalExpenses: number;
  pendingExpenses: number;
  paidExpenses: number;
  statusBreakdown: Array<{ name: string; value: number }>;
  expenseByCategory: Array<{ name: string; value: number }>;
  expenseTrend: Array<{ date: string; value: number }>;
  topCategories: Array<{
    _id: string;
    name: string;
    totalAmount: number;
    count: number;
  }>;
}

export default function ExpenseChart() {
  const user = useAppSelector((s) => s.auth.user);
  const [data, setData] = useState<ExpenseData | null>(null);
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
      const res = await analyticsApi.getExpenses(filters);
      setData(expensesData(analyticsBody(res)) as unknown as ExpenseData);
    } catch {
      toast.error('فشل في تحميل بيانات المصروفات');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <AnalyticsFilters onChange={(f) => fetchData(f)} showBranch />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card>
          <CardHeader><CardTitle className="text-sm">إجمالي المصروفات</CardTitle></CardHeader>
          <CardContent>
            {loading ? <Skeleton className="h-8 w-32" /> : (
              <div className="flex items-center gap-3">
                <DollarSign className="h-8 w-8 text-primary" />
                <span className="text-2xl font-bold">${(data?.totalExpenses ?? 0).toLocaleString(NUMBER_LOCALE)}</span>
              </div>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="text-sm">المصروفات قيد الانتظار</CardTitle></CardHeader>
          <CardContent>
            {loading ? <Skeleton className="h-8 w-32" /> : (
              <div className="flex items-center gap-3">
                <Clock className="h-8 w-8 text-amber-500" />
                <span className="text-2xl font-bold">${(data?.pendingExpenses ?? 0).toLocaleString(NUMBER_LOCALE)}</span>
              </div>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="text-sm">المصروفات المدفوعة</CardTitle></CardHeader>
          <CardContent>
            {loading ? <Skeleton className="h-8 w-32" /> : (
              <div className="flex items-center gap-3">
                <CheckCircle className="h-8 w-8 text-medical" />
                <span className="text-2xl font-bold">${(data?.paidExpenses ?? 0).toLocaleString(NUMBER_LOCALE)}</span>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader><CardTitle className="text-sm font-medium">المصروفات حسب الحالة</CardTitle></CardHeader>
          <CardContent>
            {loading ? <Skeleton className="h-64 w-full" /> : (
              !data?.statusBreakdown?.length ? (
                <div className="h-64 flex items-center justify-center text-muted-foreground">لا توجد بيانات</div>
              ) : (
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={data.statusBreakdown}
                        cx="50%"
                        cy="50%"
                        outerRadius={80}
                        dataKey="value"
                        label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}
                      >
                        {data.statusBreakdown.map((_, i) => (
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
          <CardHeader><CardTitle className="text-sm font-medium">المصروفات حسب الفئة</CardTitle></CardHeader>
          <CardContent>
            {loading ? <Skeleton className="h-64 w-full" /> : (
              !data?.expenseByCategory?.length ? (
                <div className="h-64 flex items-center justify-center text-muted-foreground">لا توجد بيانات</div>
              ) : (
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={data.expenseByCategory}
                        cx="50%"
                        cy="50%"
                        outerRadius={80}
                        dataKey="value"
                        label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}
                      >
                        {data.expenseByCategory.map((_, i) => (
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
      </div>

      <TrendChart
        data={data?.expenseTrend || []}
        title="اتجاه المصروفات"
        color="#ef4444"
        loading={loading}
      />

      <Card>
        <CardHeader><CardTitle className="text-sm font-medium">أكثر فئات المصروفات</CardTitle></CardHeader>
        <CardContent>
          {loading ? (
            <div className="space-y-3">
              {Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-12 w-full" />)}
            </div>
          ) : (
            !data?.topCategories?.length ? (
              <div className="text-center py-8 text-muted-foreground">لا توجد بيانات</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border/60">
                      <th className="text-right py-2 px-3 font-medium text-muted-foreground">الفئة</th>
                      <th className="text-right py-2 px-3 font-medium text-muted-foreground">العدد</th>
                      <th className="text-right py-2 px-3 font-medium text-muted-foreground">المبلغ الإجمالي</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.topCategories.map((cat) => (
                      <tr key={cat._id} className="border-b border-border/30 hover:bg-muted/50">
                        <td className="py-2 px-3 font-medium">{cat.name}</td>
                        <td className="py-2 px-3">{cat.count}</td>
                        <td className="py-2 px-3 text-destructive font-medium">
                          ${cat.totalAmount.toLocaleString(NUMBER_LOCALE)}
                        </td>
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
  );
}
