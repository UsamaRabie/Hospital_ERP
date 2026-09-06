'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { DashboardLayout } from '@/components/shared/DashboardLayout';
import { StatCard } from '@/components/shared/StatCard';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { dashboardApi } from '@/lib/api';
import { formatPrice } from '@/lib/utils';
import { Banknote, DollarSign, TrendingDown, Wallet, Landmark, AlertCircle, FileText, PieChart } from 'lucide-react';

const methodLabels: Record<string, string> = {
  cash: 'نقدي',
  card: 'بطاقة',
  bank_transfer: 'تحويل بنكي',
  other: 'أخرى',
};

export default function AccountantDashboardPage() {
  const [summary, setSummary] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    dashboardApi.getSummary()
      .then((res) => setSummary(res.data.dashboard))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const f = summary?.finance;

  return (
    <DashboardLayout allowedRoles={['accountant', 'hospital_admin']}>
      <div className="space-y-8">
        <div>
          <h1 className="text-3xl font-bold">لوحة المحاسبة</h1>
          <p className="text-muted-foreground mt-1">الوضع المالي للمستشفى</p>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">{[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-32 rounded-xl" />)}</div>
        ) : (
          <>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              <StatCard title="تحصيل نقدي اليوم" value={formatPrice(f?.todayCollections || 0)} icon={<Banknote className="h-6 w-6" />} />
              <StatCard title="تحصيل الشهر" value={formatPrice(f?.monthCollections || 0)} icon={<Banknote className="h-6 w-6" />} />
              <StatCard title="إيرادات الشهر (المفوتر)" value={formatPrice(f?.monthRevenue || 0)} icon={<DollarSign className="h-6 w-6" />} />
              <StatCard title="مصروفات الشهر" value={formatPrice(f?.monthExpenses || 0)} icon={<TrendingDown className="h-6 w-6" />} />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              <StatCard title="مستحقات غير محصلة" value={formatPrice(f?.outstandingReceivables || 0)} description={`${f?.outstandingCount || 0} فاتورة`} icon={<AlertCircle className="h-6 w-6" />} />
              <StatCard title="فواتير اليوم" value={`${f?.invoicedToday?.count || 0}`} description={formatPrice(f?.invoicedToday?.amount || 0)} icon={<FileText className="h-6 w-6" />} />
              <StatCard title="صافي الشهر" value={formatPrice(f?.netThisMonth || 0)} icon={<Wallet className="h-6 w-6" />} />
              <StatCard title="رواتب معلقة" value={`${f?.unpaidSalaries?.count || 0}`} description={formatPrice(f?.unpaidSalaries?.total || 0)} icon={<Landmark className="h-6 w-6" />} />
            </div>

            {f && (
              <Card>
                <CardContent className="p-4 space-y-3">
                  <p className="font-semibold flex items-center gap-2"><PieChart className="h-4 w-4" /> التحصيل حسب الطريقة (هذا الشهر)</p>
                  {(f.collectionsByMethod || []).length === 0 ? (
                    <p className="text-sm text-muted-foreground">لا توجد تحصيلات هذا الشهر</p>
                  ) : (
                    <div className="space-y-2">
                      {f.collectionsByMethod.map((m: { method: string; total: number; count: number }) => {
                        const max = Math.max(...f.collectionsByMethod.map((x: { total: number }) => x.total), 1);
                        const pct = Math.round((m.total / max) * 100);
                        return (
                          <div key={m.method} className="flex items-center gap-3 text-sm">
                            <span className="w-28 shrink-0">{methodLabels[m.method] || m.method}</span>
                            <div className="flex-1 h-2 rounded-full bg-muted overflow-hidden">
                              <div className="h-full bg-primary rounded-full" style={{ width: `${Math.max(pct, 4)}%` }} />
                            </div>
                            <span className="w-32 text-left font-semibold">{formatPrice(m.total)}</span>
                            <span className="w-16 text-left text-muted-foreground">{m.count} عملية</span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </CardContent>
              </Card>
            )}

            {f && f.unpaidSalaries.count > 0 && (
              <Card className="border-yellow-500 bg-yellow-50 dark:bg-yellow-950">
                <CardContent className="p-4 flex items-center justify-between">
                  <div>
                    <p className="font-semibold text-yellow-800 dark:text-yellow-200 flex items-center gap-2"><Landmark className="h-4 w-4" /> رواتب غير مدفوعة</p>
                    <p className="text-sm text-yellow-600 dark:text-yellow-400">{f.unpaidSalaries.count} سجل بإجمالي {formatPrice(f.unpaidSalaries.total)}</p>
                  </div>
                  <Link href="/accountant/salaries"><Button size="sm">متابعة</Button></Link>
                </CardContent>
              </Card>
            )}

            <div className="flex flex-wrap gap-3">
              <Link href="/accountant/report"><Button>التقرير المالي التفصيلي</Button></Link>
              <Link href="/accountant/expenses"><Button variant="outline">إدارة المصروفات</Button></Link>
              <Link href="/accountant/salaries"><Button variant="outline">الرواتب</Button></Link>
              <Link href="/employees"><Button variant="outline">الموظفون</Button></Link>
            </div>
          </>
        )}
      </div>
    </DashboardLayout>
  );
}

