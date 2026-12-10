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
import { Landmark } from 'lucide-react';
import { round2HalfUp } from '@/lib/money';

interface BSSection {
  name: string;
  nameAr?: string;
  total: number;
  /* The API nests the account document: {account: {code, name, nameAr}, balance} */
  accounts: Array<{
    account?: { code?: string; name?: string; nameAr?: string };
    code?: string;
    name?: string;
    nameAr?: string;
    balance: number;
  }>;
}

interface BSData {
  assets: BSSection;
  liabilities: BSSection;
  equity: BSSection & { netIncome?: number };
  /* the server decides balance, with a half-piaster tolerance */
  isBalanced?: boolean;
}

export default function BalanceSheetReport() {
  const user = useAppSelector((s) => s.auth.user);
  const canView = hasPermission(user?.permissions, PERMISSIONS.ACCOUNTING_VIEW_BALANCE_SHEET);

  const [data, setData] = useState<BSData | null>(null);
  const [loading, setLoading] = useState(true);
  const [asOf, setAsOf] = useState(new Date().toISOString().split('T')[0]);

  const load = useCallback(async () => {
    if (!canView) return;
    setLoading(true);
    try {
      const res = await accountingApi.getBalanceSheet({ asOfDate: asOf });
      setData((res.data as { data: BSData }).data);
    } catch {
      toast.error('تعذر تحميل الميزانية العمومية');
    } finally {
      setLoading(false);
    }
  }, [asOf, canView]);

  useEffect(() => { void load(); }, [load]);

  if (!canView) return <div className="py-12 text-center text-muted-foreground">غير مصرح بالعرض</div>;

  /* Balance is decided by the API (isBalanced, half-piaster tolerance). The
     difference shown is the same arithmetic, rounded, so the number and the
     verdict cannot disagree. */
  const netIncome = data?.equity.netIncome ?? 0;
  const liabilitiesAndEquity = round2HalfUp((data?.liabilities.total ?? 0) + (data?.equity.total ?? 0) + netIncome);
  const difference = round2HalfUp((data?.assets.total ?? 0) - liabilitiesAndEquity);
  const balanced = data?.isBalanced ?? Math.abs(difference) < 0.005;

  const renderSection = (title: string, section: BSSection, color: string) => (
    <div>
      <h3 className={`text-sm font-bold ${color} mb-2`}>{title}</h3>
      <div className="border rounded-lg overflow-hidden">
        <table className="w-full text-sm">
          <thead><tr className="border-b bg-muted/30"><th className="text-right py-2 px-3 font-medium">الحساب</th><th className="text-right py-2 px-3 font-medium">المبلغ</th></tr></thead>
          <tbody>
            {section.accounts.map((a, i) => (
              <tr key={i} className="border-b hover:bg-muted/20">
                <td className="py-2 px-3">
                  <span className="font-mono text-xs text-muted-foreground">{a.account?.code ?? a.code ?? ''}</span>{' '}
                  {a.account?.nameAr || a.account?.name || a.nameAr || a.name || ''}
                </td>
                <td className="py-2 px-3 font-mono">{a.balance.toLocaleString(NUMBER_LOCALE)}</td>
              </tr>
            ))}
            {section.accounts.length === 0 && <tr><td colSpan={2} className="py-3 text-center text-muted-foreground text-xs">لا توجد حسابات</td></tr>}
          </tbody>
          <tfoot><tr className="font-bold bg-muted/20"><td className="py-2 px-3">الإجمالي</td><td className="py-2 px-3 font-mono">{section.total.toLocaleString(NUMBER_LOCALE)}</td></tr></tfoot>
        </table>
      </div>
    </div>
  );

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle className="text-base flex items-center gap-2"><Landmark className="h-5 w-5 text-primary" /> الميزانية العمومية</CardTitle>
        <div className="flex items-center gap-2">
          <Input type="date" value={asOf} onChange={(e) => setAsOf(e.target.value)} className="w-44" />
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
            {renderSection('الأصول', data.assets, 'text-blue-600')}
            {renderSection('الخصوم', data.liabilities, 'text-red-600')}
            {renderSection('حقوق الملكية', data.equity, 'text-emerald-600')}

            {/* Validation */}
            <div className="border-t-2 pt-4 space-y-2">
              <div className="flex justify-between items-center">
                <span className="font-bold">إجمالي الأصول</span>
                <span className="font-mono font-bold">{data.assets.total.toLocaleString(NUMBER_LOCALE)}</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="font-bold">إجمالي الخصوم + حقوق الملكية</span>
                <span className="font-mono font-bold">{liabilitiesAndEquity.toLocaleString(NUMBER_LOCALE)}</span>
              </div>
              <div className="flex justify-between items-center border-t pt-2">
                <span className="text-lg font-bold">الفرق</span>
                <span className={`text-lg font-bold ${balanced ? 'text-emerald-600' : 'text-red-600'}`}>
                  {difference.toLocaleString(NUMBER_LOCALE)}
                </span>
              </div>
              {!balanced && <p className="text-destructive text-sm">تنبيه: الميزانية غير متوازنة!</p>}
              {balanced && <p className="text-emerald-600 text-sm">الميزانية متوازنة</p>}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
