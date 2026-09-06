'use client';

import { useCallback, useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { DashboardLayout } from '@/components/shared/DashboardLayout';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Select } from '@/components/ui/select';
import { financeApi } from '@/lib/api';
import { formatPrice } from '@/lib/utils';

/* recharts (~400KB) is code-split: only downloaded when the page renders */
const RevenueExpenseChart = dynamic(() => import('@/components/charts/RevenueExpenseChart'), {
  ssr: false,
  loading: () => <div className="h-80 flex items-center justify-center text-sm text-muted-foreground">جاري تحميل الرسم البياني...</div>,
});

interface FinanceReport {
  period: { from: string; to: string; groupFormat: string };
  summary: { totalRevenue: number; totalExpenses: number; netResult: number };
  revenueByPeriod: { _id: string; total: number }[];
  expensesByPeriod: { _id: string; total: number }[];
  expensesByCategory: { _id: string; total: number }[];
  revenueByDepartment: { name: string; total: number; count: number }[];
  revenueBySpecialty: { name: string; total: number; count: number }[];
  revenueByDoctor: { name: string; total: number; count: number }[];
}

export default function FinanceReportPage() {
  const [period, setPeriod] = useState('month');
  const [report, setReport] = useState<FinanceReport | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(() => {
    setLoading(true);
    financeApi.getReport({ period })
      .then((res) => setReport(res.data.report))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [period]);

  useEffect(() => { load(); }, [load]);

  const chartData = (report?.revenueByPeriod || []).map((r, i) => ({
    name: r._id,
    إيرادات: r.total,
    مصروفات: report?.expensesByPeriod[i]?.total || 0,
  }));
  // merge by key to be safe
  const mergedMap = new Map<string, { name: string; إيرادات: number; مصروفات: number }>();
  for (const r of report?.revenueByPeriod || []) {
    mergedMap.set(r._id, { name: r._id, إيرادات: r.total, مصروفات: mergedMap.get(r._id)?.مصروفات || 0 });
  }
  for (const e of report?.expensesByPeriod || []) {
    const existing = mergedMap.get(e._id);
    if (existing) existing.مصروفات = e.total;
    else mergedMap.set(e._id, { name: e._id, إيرادات: 0, مصروفات: e.total });
  }
  const mergedData = Array.from(mergedMap.values());

  return (
    <DashboardLayout allowedRoles={['accountant', 'hospital_admin']}>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold">التقرير المالي</h1>
            <p className="text-muted-foreground mt-1 text-sm">الإيرادات والمصروفات حسب الفترة</p>
          </div>
          <div className="w-40">
            <Select
              value={period}
              onChange={(e: any) => setPeriod(e.target.value)}
              options={[
                { value: 'day', label: 'اليوم' },
                { value: 'month', label: 'هذا الشهر' },
                { value: 'year', label: 'هذه السنة' },
              ]}
            />
          </div>
        </div>

        {loading ? (
          <Card><CardContent className="p-10 text-center"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto" /></CardContent></Card>
        ) : !report ? (
          <Card><CardContent className="p-10 text-center text-muted-foreground">لا توجد بيانات</CardContent></Card>
        ) : (
          <>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <Card><CardContent className="p-6">
                <p className="text-sm text-muted-foreground">إجمالي الإيرادات</p>
                <p className="text-2xl font-bold text-green-600 mt-2">{formatPrice(report.summary.totalRevenue)}</p>
              </CardContent></Card>
              <Card><CardContent className="p-6">
                <p className="text-sm text-muted-foreground">إجمالي المصروفات</p>
                <p className="text-2xl font-bold text-red-500 mt-2">{formatPrice(report.summary.totalExpenses)}</p>
              </CardContent></Card>
              <Card><CardContent className="p-6">
                <p className="text-sm text-muted-foreground">الصافي</p>
                <p className={`text-2xl font-bold mt-2 ${report.summary.netResult >= 0 ? 'text-green-600' : 'text-red-500'}`}>
                  {formatPrice(report.summary.netResult)}
                </p>
              </CardContent></Card>
            </div>

            <Card>
              <CardHeader><CardTitle>الإيرادات مقابل المصروفات</CardTitle></CardHeader>
              <CardContent>
                <div className="h-80">
                  <RevenueExpenseChart data={mergedData} />
                </div>
              </CardContent>
            </Card>

            <div className="grid lg:grid-cols-3 gap-4">
              <Card>
                <CardHeader><CardTitle className="text-base">إيرادات حسب القسم</CardTitle></CardHeader>
                <CardContent>
                  {report.revenueByDepartment.length === 0 ? (
                    <p className="text-sm text-muted-foreground">لا توجد بيانات</p>
                  ) : (
                    <ul className="space-y-2 text-sm">
                      {report.revenueByDepartment.map((d, i) => (
                        <li key={i} className="flex justify-between"><span>{d.name}</span><span className="font-semibold">{formatPrice(d.total)}</span></li>
                      ))}
                    </ul>
                  )}
                </CardContent>
              </Card>
              <Card>
                <CardHeader><CardTitle className="text-base">إيرادات حسب التخصص</CardTitle></CardHeader>
                <CardContent>
                  {report.revenueBySpecialty.length === 0 ? (
                    <p className="text-sm text-muted-foreground">لا توجد بيانات</p>
                  ) : (
                    <ul className="space-y-2 text-sm">
                      {report.revenueBySpecialty.map((d, i) => (
                        <li key={i} className="flex justify-between"><span>{d.name}</span><span className="font-semibold">{formatPrice(d.total)}</span></li>
                      ))}
                    </ul>
                  )}
                </CardContent>
              </Card>
              <Card>
                <CardHeader><CardTitle className="text-base">أعلى الأطباء إيراداً</CardTitle></CardHeader>
                <CardContent>
                  {report.revenueByDoctor.length === 0 ? (
                    <p className="text-sm text-muted-foreground">لا توجد بيانات</p>
                  ) : (
                    <ul className="space-y-2 text-sm">
                      {report.revenueByDoctor.slice(0, 10).map((d, i) => (
                        <li key={i} className="flex justify-between"><span>{d.name}</span><span className="font-semibold">{formatPrice(d.total)}</span></li>
                      ))}
                    </ul>
                  )}
                </CardContent>
              </Card>
            </div>

            <Card>
              <CardHeader><CardTitle className="text-base">المصروفات حسب التصنيف</CardTitle></CardHeader>
              <CardContent>
                {report.expensesByCategory.length === 0 ? (
                  <p className="text-sm text-muted-foreground">لا توجد بيانات</p>
                ) : (
                  <ul className="grid md:grid-cols-2 gap-2 text-sm">
                    {report.expensesByCategory.map((c, i) => (
                      <li key={i} className="flex justify-between border-b pb-1"><span>{c._id}</span><span className="font-semibold">{formatPrice(c.total)}</span></li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          </>
        )}
      </div>
    </DashboardLayout>
  );
}
