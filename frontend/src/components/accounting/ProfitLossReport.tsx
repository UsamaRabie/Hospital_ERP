'use client';
import { NUMBER_LOCALE } from '@/lib/format';

import { useCallback, useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { accountingApi } from '@/lib/api';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';
import { useAppSelector } from '@/hooks/redux';
import toast from 'react-hot-toast';
import { TrendingUp } from 'lucide-react';

interface PLSection {
  name: string;
  nameAr?: string;
  total: number;
  accounts: Array<{ code: string; name: string; nameAr?: string; balance: number }>;
}

interface PLData {
  revenue: PLSection;
  /* the API names this section `expenses` */
  expenses: PLSection;
  netIncome: number;
}

export default function ProfitLossReport() {
  const user = useAppSelector((s) => s.auth.user);
  const canView = hasPermission(user?.permissions, PERMISSIONS.ACCOUNTING_VIEW_PNL);

  const [data, setData] = useState<PLData | null>(null);
  const [loading, setLoading] = useState(true);
  const [from, setFrom] = useState(new Date(new Date().getFullYear(), 0, 1).toISOString().split('T')[0]);
  const [to, setTo] = useState(new Date().toISOString().split('T')[0]);

  const load = useCallback(async () => {
    if (!canView) return;
    setLoading(true);
    try {
      const res = await accountingApi.getProfitLoss({ dateFrom: from, dateTo: to });
      setData((res.data as { data: PLData }).data);
    } catch {
      toast.error('تعذر تحميل قائمة الدخل');
    } finally {
      setLoading(false);
    }
  }, [from, to, canView]);

  useEffect(() => { void load(); }, [load]);

  if (!canView) return <div className="py-12 text-center text-muted-foreground">غير مصرح بالعرض</div>;

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle className="text-base flex items-center gap-2"><TrendingUp className="h-5 w-5 text-primary" /> قائمة الدخل</CardTitle>
        <div className="flex items-center gap-2">
          <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="w-40" />
          <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="w-40" />
          <Button size="sm" onClick={load}>عرض</Button>
        </div>
      </CardHeader>
      <CardContent>
        {loading ? (
          <div className="py-12 text-center text-muted-foreground">جارٍ التحميل...</div>
        ) : !data ? (
          <div className="py-12 text-center text-muted-foreground">لا توجد بيانات</div>
        ) : (
          <div className="space-y-6">
            {/* Revenue */}
            <div>
              <h3 className="text-sm font-bold text-emerald-600 mb-2">الإيرادات</h3>
              <div className="border rounded-lg overflow-hidden">
                <table className="w-full text-sm">
                  <thead><tr className="border-b bg-muted/30"><th className="text-right py-2 px-3 font-medium">الحساب</th><th className="text-right py-2 px-3 font-medium">المبلغ</th></tr></thead>
                  <tbody>
                    {data.revenue.accounts.map((a, i) => (
                      <tr key={i} className="border-b hover:bg-muted/20">
                        <td className="py-2 px-3"><span className="font-mono text-xs text-muted-foreground">{a.code}</span> {a.nameAr || a.name}</td>
                        <td className="py-2 px-3 font-mono">{a.balance.toLocaleString(NUMBER_LOCALE)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot><tr className="font-bold bg-emerald-50 dark:bg-emerald-950/20"><td className="py-2 px-3">إجمالي الإيرادات</td><td className="py-2 px-3 font-mono">{data.revenue.total.toLocaleString(NUMBER_LOCALE)}</td></tr></tfoot>
                </table>
              </div>
            </div>

            {/* Expense */}
            <div>
              <h3 className="text-sm font-bold text-red-600 mb-2">المصروفات</h3>
              <div className="border rounded-lg overflow-hidden">
                <table className="w-full text-sm">
                  <thead><tr className="border-b bg-muted/30"><th className="text-right py-2 px-3 font-medium">الحساب</th><th className="text-right py-2 px-3 font-medium">المبلغ</th></tr></thead>
                  <tbody>
                    {data.expenses.accounts.map((a, i) => (
                      <tr key={i} className="border-b hover:bg-muted/20">
                        <td className="py-2 px-3"><span className="font-mono text-xs text-muted-foreground">{a.code}</span> {a.nameAr || a.name}</td>
                        <td className="py-2 px-3 font-mono">{a.balance.toLocaleString(NUMBER_LOCALE)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot><tr className="font-bold bg-red-50 dark:bg-red-950/20"><td className="py-2 px-3">إجمالي المصروفات</td><td className="py-2 px-3 font-mono">{data.expenses.total.toLocaleString(NUMBER_LOCALE)}</td></tr></tfoot>
                </table>
              </div>
            </div>

            {/* Net Income */}
            <div className="border-t-2 pt-4 flex justify-between items-center">
              <span className="text-lg font-bold">صافي الدخل</span>
              <span className={`text-lg font-bold ${data.netIncome >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>
                {data.netIncome.toLocaleString(NUMBER_LOCALE)}
              </span>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
