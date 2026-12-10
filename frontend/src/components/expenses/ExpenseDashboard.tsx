'use client';
import { DATE_LOCALE, NUMBER_LOCALE } from '@/lib/format';

import { useCallback, useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { expenseApi } from '@/lib/api';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';
import { useAppSelector } from '@/hooks/redux';
import toast from 'react-hot-toast';
import {
  Receipt,
  AlertTriangle,
  TrendingUp,
  CheckCircle,
  Clock,
  Ban,
  RotateCcw,
  FileText,
} from 'lucide-react';

interface DashboardData {
  /* the API groups by status, so this is a list of { _id: status, count, total } */
  statusBreakdown: Array<{ _id: string; count: number; total: number }>;
  categoryBreakdown: Array<{
    category: string;
    count: number;
    total: number;
  }>;
  overdueExpenses: Array<{
    _id: string;
    expenseNumber: string;
    title: string;
    category: string;
    totalAmount: number;
    daysOverdue: number;
  }>;
  totalPaid: number;
  recentExpenses: Array<{
    _id: string;
    expenseNumber: string;
    title: string;
    category: string;
    totalAmount: number;
    status: string;
    createdAt: string;
  }>;
}

const categoryLabel = (c: string) => {
  const map: Record<string, string> = {
    rent: 'إيجار',
    utilities: 'مرافق',
    salaries: 'رواتب',
    supplies: 'مستلزمات',
    maintenance: 'صيانة',
    marketing: 'تسويق',
    travel: 'سفر',
    insurance: 'تأمين',
    other: 'أخرى',
  };
  return map[c] || c;
};

const statusLabel = (s: string) => {
  const map: Record<string, string> = {
    draft: 'مسودة',
    pending: 'قيد المراجعة',
    approved: 'موافق عليه',
    paid: 'مدفوع',
    reversed: 'معكوس',
    rejected: 'مرفوض',
  };
  return map[s] || s;
};

const statusBadgeClass = (s: string) => {
  const map: Record<string, string> = {
    draft: 'bg-slate-100 text-slate-700',
    pending: 'bg-amber-100 text-amber-700',
    approved: 'bg-blue-100 text-blue-700',
    paid: 'bg-green-100 text-green-700',
    reversed: 'bg-orange-100 text-orange-700',
  };
  return map[s] || 'bg-gray-100 text-gray-700';
};

const fmt = (n: number) => Number(n ?? 0).toLocaleString(NUMBER_LOCALE, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function ExpenseDashboard() {
  const user = useAppSelector((s) => s.auth.user);
  const canView = hasPermission(user?.permissions, PERMISSIONS.EXPENSES_VIEW_DASHBOARD);

  const [data, setData] = useState<DashboardData | null>(null);
  /* statusBreakdown arrives grouped, not as named counters */
  const statusCount = (status: string) => data?.statusBreakdown.find((s) => s._id === status)?.count ?? 0;
  const [loading, setLoading] = useState(true);

  const load = useCallback(() => {
    setLoading(true);
    expenseApi.getDashboard()
      .then((res) => setData((res.data as { data: DashboardData }).data))
      .catch(() => toast.error('تعذر تحميل لوحة تحكم المصروفات'))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { void load(); }, [load]);

  if (!canView) return null;

  if (loading) {
    return (
      <Card>
        <CardContent className="py-12 text-center text-muted-foreground">جارٍ التحميل...</CardContent>
      </Card>
    );
  }

  if (!data) return null;

  return (
    <div className="space-y-6">
      <h2 className="text-lg font-semibold flex items-center gap-2">
        <Receipt className="h-5 w-5 text-primary" /> لوحة تحكم المصروفات
      </h2>

      {/* Status Breakdown */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
        <Card>
          <CardContent className="p-4 text-center">
            <FileText className="h-6 w-6 text-slate-400 mx-auto mb-2" />
            <p className="text-2xl font-bold">{statusCount('draft')}</p>
            <p className="text-xs text-muted-foreground">مسودة</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 text-center">
            <Clock className="h-6 w-6 text-amber-400 mx-auto mb-2" />
            <p className="text-2xl font-bold text-amber-600">{statusCount('pending_approval')}</p>
            <p className="text-xs text-muted-foreground">قيد المراجعة</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 text-center">
            <CheckCircle className="h-6 w-6 text-blue-400 mx-auto mb-2" />
            <p className="text-2xl font-bold text-blue-600">{statusCount('approved')}</p>
            <p className="text-xs text-muted-foreground">موافق عليه</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 text-center">
            <TrendingUp className="h-6 w-6 text-green-400 mx-auto mb-2" />
            <p className="text-2xl font-bold text-green-600">{fmt(data.totalPaid)}</p>
            <p className="text-xs text-muted-foreground">إجمالي المدفوع</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 text-center">
            <RotateCcw className="h-6 w-6 text-orange-400 mx-auto mb-2" />
            <p className="text-2xl font-bold text-orange-600">{statusCount('reversed')}</p>
            <p className="text-xs text-muted-foreground">معكوس</p>
          </CardContent>
        </Card>
      </div>

      {/* Overdue Alert */}
      {data.overdueExpenses.length > 0 && (
        <Card className="border-amber-300 bg-amber-50">
          <CardHeader className="pb-2">
            <CardTitle className="text-base flex items-center gap-2 text-amber-700">
              <AlertTriangle className="h-5 w-5" /> مصروفات متأخرة ({data.overdueExpenses.length})
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              {data.overdueExpenses.map((e) => (
                <div key={e._id} className="flex items-center justify-between p-2 rounded bg-white/60 text-sm">
                  <span className="font-mono">{e.expenseNumber}</span>
                  <span>{e.title}</span>
                  <span className="font-semibold">{fmt(e.totalAmount)}</span>
                  <Badge className="bg-red-100 text-red-700">متأخر {e.daysOverdue} يوم</Badge>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Category Breakdown */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">التكاليف حسب الفئة</CardTitle>
          </CardHeader>
          <CardContent>
            {data.categoryBreakdown.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-6">لا توجد بيانات</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b text-muted-foreground">
                      <th className="text-right py-2 px-3 font-medium">الفئة</th>
                      <th className="text-right py-2 px-3 font-medium">العدد</th>
                      <th className="text-right py-2 px-3 font-medium">الإجمالي</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.categoryBreakdown.map((c) => (
                      <tr key={c.category} className="border-b last:border-0">
                        <td className="py-2 px-3">{categoryLabel(c.category)}</td>
                        <td className="py-2 px-3">{c.count}</td>
                        <td className="py-2 px-3 font-semibold">{fmt(c.total)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Recent Expenses */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">آخر المصروفات</CardTitle>
          </CardHeader>
          <CardContent>
            {data.recentExpenses.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-6">لا توجد مصروفات حديثة</p>
            ) : (
              <div className="space-y-3">
                {data.recentExpenses.map((e) => (
                  <div key={e._id} className="flex items-center justify-between p-3 rounded-lg bg-muted/30">
                    <div>
                      <p className="text-sm font-medium">{e.title}</p>
                      <p className="text-xs text-muted-foreground">{e.expenseNumber} — {new Date(e.createdAt).toLocaleDateString(DATE_LOCALE)}</p>
                    </div>
                    <div className="text-left">
                      <p className="text-sm font-bold">{fmt(e.totalAmount)}</p>
                      <span className={`inline-block px-2 py-0.5 rounded-full text-xs ${statusBadgeClass(e.status)}`}>
                        {statusLabel(e.status)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
