'use client';
import { DATE_LOCALE, NUMBER_LOCALE } from '@/lib/format';

import { useCallback, useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { accountingApi } from '@/lib/api';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';
import { useAppSelector } from '@/hooks/redux';
import toast from 'react-hot-toast';
import { UserCheck } from 'lucide-react';

interface ARRow {
  _id: string;
  name: string;
  type: 'patient' | 'insurance';
  outstandingAmount: number;
  invoiceCount: number;
  oldestInvoiceDate: string;
}

export default function AccountsReceivableReport() {
  const user = useAppSelector((s) => s.auth.user);
  const canView = hasPermission(user?.permissions, PERMISSIONS.ACCOUNTING_VIEW_AR);

  const [rows, setRows] = useState<ARRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [total, setTotal] = useState(0);

  const load = useCallback(async () => {
    if (!canView) return;
    setLoading(true);
    try {
      const res = await accountingApi.getAccountsReceivable();
      const d = res.data as { receivables?: ARRow[] };
      const data = d.receivables || [];
      setRows(data);
      setTotal(data.reduce((s, r) => s + r.outstandingAmount, 0));
    } catch {
      toast.error('تعذر تحميل المدينون');
    } finally {
      setLoading(false);
    }
  }, [canView]);

  useEffect(() => { void load(); }, [load]);

  if (!canView) return <div className="py-12 text-center text-muted-foreground">غير مصرح بالعرض</div>;

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle className="text-base flex items-center gap-2"><UserCheck className="h-5 w-5 text-primary" /> حسابات المدينين</CardTitle>
        <Badge variant="outline" className="font-mono">الإجمالي: {total.toLocaleString(NUMBER_LOCALE)}</Badge>
      </CardHeader>
      <CardContent>
        {loading ? (
          <div className="py-12 text-center text-muted-foreground">جارٍ التحميل...</div>
        ) : rows.length === 0 ? (
          <div className="py-12 text-center text-muted-foreground">لا توجد مبالغ مستحقة</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-muted-foreground">
                  <th className="text-right py-2 px-3 font-medium">الاسم</th>
                  <th className="text-right py-2 px-3 font-medium">النوع</th>
                  <th className="text-right py-2 px-3 font-medium">عدد الفواتير</th>
                  <th className="text-right py-2 px-3 font-medium">أقدم فاتورة</th>
                  <th className="text-right py-2 px-3 font-medium">المبلغ المستحق</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r._id} className="border-b hover:bg-muted/30">
                    <td className="py-2 px-3 font-medium">{r.name}</td>
                    <td className="py-2 px-3">
                      <Badge variant={r.type === 'patient' ? 'default' : 'outline'}>
                        {r.type === 'patient' ? 'مريض' : 'شركة تأمين'}
                      </Badge>
                    </td>
                    <td className="py-2 px-3">{r.invoiceCount}</td>
                    <td className="py-2 px-3">{new Date(r.oldestInvoiceDate).toLocaleDateString(DATE_LOCALE)}</td>
                    <td className="py-2 px-3 font-mono font-bold text-red-600">{r.outstandingAmount.toLocaleString(NUMBER_LOCALE)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 font-bold bg-muted/40">
                  <td className="py-3 px-3">الإجمالي</td>
                  <td></td>
                  <td className="py-3 px-3">{rows.reduce((s, r) => s + r.invoiceCount, 0)}</td>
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
