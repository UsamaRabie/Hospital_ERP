'use client';
import { DATE_LOCALE, NUMBER_LOCALE } from '@/lib/format';

import { useCallback, useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { accountingApi } from '@/lib/api';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';
import { useAppSelector } from '@/hooks/redux';
import toast from 'react-hot-toast';
import { Book } from 'lucide-react';

interface AccountOption {
  _id: string;
  code: string;
  name: string;
  nameAr?: string;
}

interface GLRow {
  date: string;
  journalNumber: string;
  description: string;
  debit: number;
  credit: number;
  balance: number;
}

export default function GeneralLedgerReport() {
  const user = useAppSelector((s) => s.auth.user);
  const canView = hasPermission(user?.permissions, PERMISSIONS.ACCOUNTING_VIEW_GL);

  const [accounts, setAccounts] = useState<AccountOption[]>([]);
  const [accountId, setAccountId] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [rows, setRows] = useState<GLRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    accountingApi.listAccounts({ isActive: true, limit: 500 })
      .then((r) => setAccounts((r.data as { accounts: AccountOption[] }).accounts || []))
      .catch(() => undefined);
  }, []);

  const load = useCallback(async () => {
    if (!accountId) return toast.error('اختر حساباً');
    if (!canView) return;
    setLoading(true);
    try {
      const res = await accountingApi.getGeneralLedger({ accountId, from: from || undefined, to: to || undefined });
      setRows((res.data as { entries?: GLRow[] }).entries || []);
      setLoaded(true);
    } catch {
      toast.error('تعذر تحميل دفتر الأستاذ');
    } finally {
      setLoading(false);
    }
  }, [accountId, from, to, canView]);

  if (!canView) return <div className="py-12 text-center text-muted-foreground">غير مصرح بالعرض</div>;

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle className="text-base flex items-center gap-2"><Book className="h-5 w-5 text-primary" /> دفتر الأستاذ العام</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="flex items-end gap-3 mb-6">
          <div className="flex-1">
            <label className="text-xs text-muted-foreground mb-1 block">الحساب</label>
            <Select
              value={accountId}
              onChange={(e) => setAccountId(e.target.value)}
              placeholder="اختر الحساب"
              options={accounts.map((a) => ({ value: a._id, label: `${a.code} - ${a.nameAr || a.name}` }))}
            />
          </div>
          <div>
            <label className="text-xs text-muted-foreground mb-1 block">من</label>
            <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="w-40" />
          </div>
          <div>
            <label className="text-xs text-muted-foreground mb-1 block">إلى</label>
            <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="w-40" />
          </div>
          <Button onClick={load} disabled={loading}>{loading ? 'جارٍ التحميل...' : 'عرض'}</Button>
        </div>

        {loaded && (
          rows.length === 0 ? (
            <div className="py-12 text-center text-muted-foreground">لا توجد حركات في هذه الفترة</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-muted-foreground">
                    <th className="text-right py-2 px-3 font-medium">التاريخ</th>
                    <th className="text-right py-2 px-3 font-medium">رقم القيد</th>
                    <th className="text-right py-2 px-3 font-medium">الوصف</th>
                    <th className="text-right py-2 px-3 font-medium">مدين</th>
                    <th className="text-right py-2 px-3 font-medium">دائن</th>
                    <th className="text-right py-2 px-3 font-medium">الرصيد الجاري</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r, i) => (
                    <tr key={i} className="border-b hover:bg-muted/30">
                      <td className="py-2 px-3">{new Date(r.date).toLocaleDateString(DATE_LOCALE)}</td>
                      <td className="py-2 px-3 font-mono text-xs">{r.journalNumber}</td>
                      <td className="py-2 px-3">{r.description}</td>
                      <td className="py-2 px-3 font-mono">{r.debit > 0 ? r.debit.toLocaleString(NUMBER_LOCALE) : '-'}</td>
                      <td className="py-2 px-3 font-mono">{r.credit > 0 ? r.credit.toLocaleString(NUMBER_LOCALE) : '-'}</td>
                      <td className="py-2 px-3 font-mono font-bold">{r.balance.toLocaleString(NUMBER_LOCALE)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        )}
      </CardContent>
    </Card>
  );
}
