'use client';
import { DATE_LOCALE, NUMBER_LOCALE } from '@/lib/format';

import { useCallback, useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { accountingApi } from '@/lib/api';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';
import { useAppSelector } from '@/hooks/redux';
import toast from 'react-hot-toast';
import { UserX } from 'lucide-react';

interface APRow {
  _id: string;
  name: string;
  outstandingAmount: number;
  billCount: number;
  oldestBillDate: string;
}

export default function AccountsPayableReport() {
  const user = useAppSelector((s) => s.auth.user);
  const canView = hasPermission(user?.permissions, PERMISSIONS.ACCOUNTING_VIEW_AP);

  const [rows, setRows] = useState<APRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [total, setTotal] = useState(0);

  const load = useCallback(async () => {
    if (!canView) return;
    setLoading(true);
    try {
      const res = await accountingApi.getAccountsPayable();
      const d = res.data as { payables?: APRow[] };
      const data = d.payables || [];
      setRows(data);
      setTotal(data.reduce((s, r) => s + r.outstandingAmount, 0));
    } catch {
      toast.error('تعذر تحميل الدائنون');
    } finally {
      setLoading(false);
    }
  }, [canView]);

  useEffect(() => { void load(); }, [load]);

  if (!canView) return <div className="py-12 text-center text-muted-foreground">غير مصرح بالعرض</div>;

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle className="text-base flex items-center gap-2"><UserX className="h-5 w-5 text-primary" /> حسابات الدائنين</CardTitle>
        <Badge variant="outline" className="font-mono">الإجمالي: {total.toLocaleString(NUMBER_LOCALE)}</Badge>
      </CardHeader>
      <CardContent>
        {loading ? (
          <div className="py-12 text-center text-muted-foreground">جارٍ التحميل...</div>
        ) : rows.length === 0 ? (
          <div className="py-12 text-center text-muted-foreground">لا توجد مبالغ مستحقة للدائنين</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-muted-foreground">
                  <th className="text-right py-2 px-3 font-medium">المورد</th>
                  <th className="text-right py-2 px-3 font-medium">عدد الفواتير</th>
                  <th className="text-right py-2 px-3 font-medium">أقدم فاتورة</th>
                  <th className="text-right py-2 px-3 font-medium">المبلغ المستحق</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r._id} className="border-b hover:bg-muted/30">
                    <td className="py-2 px-3 font-medium">{r.name}</td>
                    <td className="py-2 px-3">{r.billCount}</td>
                    <td className="py-2 px-3">{new Date(r.oldestBillDate).toLocaleDateString(DATE_LOCALE)}</td>
                    <td className="py-2 px-3 font-mono font-bold text-red-600">{r.outstandingAmount.toLocaleString(NUMBER_LOCALE)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 font-bold bg-muted/40">
                  <td className="py-3 px-3">الإجمالي</td>
                  <td className="py-3 px-3">{rows.reduce((s, r) => s + r.billCount, 0)}</td>
                  <td></td>
                  <td className="py-3 px-3 font-mono">{total.toLocaleString(NUMBER_LOCALE)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
