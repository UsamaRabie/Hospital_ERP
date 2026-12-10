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
import { Scale } from 'lucide-react';

interface TrialBalanceRow {
  account: { _id: string; code: string; name: string; nameAr?: string; type: string };
  debit: number;
  credit: number;
  balance: number;
}

export default function TrialBalanceReport() {
  const user = useAppSelector((s) => s.auth.user);
  const canView = hasPermission(user?.permissions, PERMISSIONS.ACCOUNTING_VIEW_TRIAL_BALANCE);

  const [rows, setRows] = useState<TrialBalanceRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [asOf, setAsOf] = useState(new Date().toISOString().split('T')[0]);
  const [totalDebit, setTotalDebit] = useState(0);
  const [totalCredit, setTotalCredit] = useState(0);

  const load = useCallback(async () => {
    if (!canView) return;
    setLoading(true);
    try {
      const res = await accountingApi.getTrialBalance({ asOf });
      const d = res.data as { rows?: TrialBalanceRow[] };
      const data = d.rows || [];
      setRows(data);
      setTotalDebit(data.reduce((s, r) => s + r.debit, 0));
      setTotalCredit(data.reduce((s, r) => s + r.credit, 0));
    } catch {
      toast.error('تعذر تحميل ميزان المراجعة');
    } finally {
      setLoading(false);
    }
  }, [asOf, canView]);

  useEffect(() => { void load(); }, [load]);

  if (!canView) return <div className="py-12 text-center text-muted-foreground">غير مصرح بالعرض</div>;

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle className="text-base flex items-center gap-2"><Scale className="h-5 w-5 text-primary" /> ميزان المراجعة</CardTitle>
        <div className="flex items-center gap-2">
          <Input type="date" value={asOf} onChange={(e) => setAsOf(e.target.value)} className="w-44" />
          <Button size="sm" onClick={load}>عرض</Button>
        </div>
      </CardHeader>
      <CardContent>
        {loading ? (
          <div className="py-12 text-center text-muted-foreground">جارٍ التحميل...</div>
        ) : rows.length === 0 ? (
          <div className="py-12 text-center text-muted-foreground">لا توجد بيانات</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-muted-foreground">
                  <th className="text-right py-2 px-3 font-medium">كود الحساب</th>
                  <th className="text-right py-2 px-3 font-medium">اسم الحساب</th>
                  <th className="text-right py-2 px-3 font-medium">النوع</th>
                  <th className="text-right py-2 px-3 font-medium">مدين</th>
                  <th className="text-right py-2 px-3 font-medium">دائن</th>
                  <th className="text-right py-2 px-3 font-medium">الرصيد</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={i} className="border-b hover:bg-muted/30">
                    <td className="py-2 px-3 font-mono text-xs">{r.account.code}</td>
                    <td className="py-2 px-3">{r.account.nameAr || r.account.name}</td>
                    <td className="py-2 px-3">{r.account.type}</td>
                    <td className="py-2 px-3 font-mono">{r.debit > 0 ? r.debit.toLocaleString(NUMBER_LOCALE) : '-'}</td>
                    <td className="py-2 px-3 font-mono">{r.credit > 0 ? r.credit.toLocaleString(NUMBER_LOCALE) : '-'}</td>
                    <td className="py-2 px-3 font-mono font-bold">{r.balance.toLocaleString(NUMBER_LOCALE)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 font-bold bg-muted/40">
                  <td colSpan={3} className="py-3 px-3">الإجمالي</td>
                  <td className="py-3 px-3 font-mono">{totalDebit.toLocaleString(NUMBER_LOCALE)}</td>
                  <td className="py-3 px-3 font-mono">{totalCredit.toLocaleString(NUMBER_LOCALE)}</td>
                  <td className="py-3 px-3 font-mono">{(totalDebit - totalCredit).toLocaleString(NUMBER_LOCALE)}</td>
                </tr>
              </tfoot>
            </table>
            {totalDebit !== totalCredit && (
              <p className="text-destructive text-sm mt-2">تنبيه: المدين لا يساوي الدائن</p>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
