'use client';
import RowActions from '@/components/shared/RowActions';
import { DATE_LOCALE } from '@/lib/format';

import { useCallback, useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Modal } from '@/components/ui/modal';
import { Input } from '@/components/ui/input';
import { accountingApi } from '@/lib/api';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';
import { useAppSelector } from '@/hooks/redux';
import toast from 'react-hot-toast';
import { Calendar, PlusCircle, Lock } from 'lucide-react';

interface Period {
  _id: string;
  name: string;
  startDate: string;
  endDate: string;
  status: string;
  closedBy?: { name: string };
  closedAt?: string;
}

const statusBadge = (s: string) => {
  const map: Record<string, { label: string; variant: 'default' | 'secondary' | 'destructive' | 'outline' }> = {
    open: { label: 'مفتوح', variant: 'default' },
    closed: { label: 'مغلق', variant: 'secondary' },
  };
  const info = map[s] || { label: s, variant: 'secondary' as const };
  return <Badge variant={info.variant}>{info.label}</Badge>;
};

const emptyForm = { name: '', startDate: '', endDate: '' };

export default function PeriodManager() {
  const user = useAppSelector((s) => s.auth.user);
  const canClose = hasPermission(user?.permissions, PERMISSIONS.ACCOUNTING_CLOSE_PERIOD);

  const [rows, setRows] = useState<Period[]>([]);
  const [loading, setLoading] = useState(true);
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await accountingApi.listPeriods({ limit: 100 });
      setRows((res.data as { periods?: Period[] }).periods || []);
    } catch {
      toast.error('تعذر تحميل الفترات المحاسبية');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const submitCreate = async () => {
    if (!form.name.trim()) return toast.error('اسم الفترة مطلوب');
    if (!form.startDate || !form.endDate) return toast.error('تاريخ البداية والنهاية مطلوبان');
    try {
      await accountingApi.createPeriod(form as unknown as Record<string, unknown>);
      toast.success('تم إنشاء الفترة');
      setFormOpen(false);
      setForm(emptyForm);
      void load();
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'خطأ';
      toast.error(msg);
    }
  };

  const handleClose = async (id: string) => {
    try {
      await accountingApi.closePeriod(id);
      toast.success('تم إغلاق الفترة');
      void load();
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'خطأ';
      toast.error(msg);
    }
  };

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle className="text-base flex items-center gap-2"><Calendar className="h-5 w-5 text-primary" /> الفترات المحاسبية</CardTitle>
        {canClose && <Button size="sm" onClick={() => setFormOpen(true)}><PlusCircle className="h-4 w-4 mr-1" /> فترة جديدة</Button>}
      </CardHeader>
      <CardContent>
        {loading ? (
          <div className="py-12 text-center text-muted-foreground">جارٍ التحميل...</div>
        ) : rows.length === 0 ? (
          <div className="py-12 text-center text-muted-foreground">لا توجد فترات محاسبية</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-muted-foreground">
                  <th className="text-right py-2 px-3 font-medium">الاسم</th>
                  <th className="text-right py-2 px-3 font-medium">من</th>
                  <th className="text-right py-2 px-3 font-medium">إلى</th>
                  <th className="text-right py-2 px-3 font-medium">الحالة</th>
                  <th className="text-right py-2 px-3 font-medium">أغلقها</th>
                  <th className="text-right py-2 px-3 font-medium">إجراءات</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r._id} className="border-b hover:bg-muted/30">
                    <td className="py-2 px-3 font-medium">{r.name}</td>
                    <td className="py-2 px-3">{new Date(r.startDate).toLocaleDateString(DATE_LOCALE)}</td>
                    <td className="py-2 px-3">{new Date(r.endDate).toLocaleDateString(DATE_LOCALE)}</td>
                    <td className="py-2 px-3">{statusBadge(r.status)}</td>
                    <td className="py-2 px-3">{r.closedBy?.name || '-'}</td>
                    <td className="py-2 px-3"><RowActions>
                      {r.status === 'open' && canClose && (
                        <Button variant="ghost" size="sm" onClick={() => handleClose(r._id)}>
                          <Lock className="h-3.5 w-3.5 mr-1" /> إغلاق
                        </Button>
                      )}
                    </RowActions></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>

      <Modal isOpen={formOpen} onClose={() => setFormOpen(false)} title="فترة محاسبية جديدة">
        <div className="space-y-4">
          <Input placeholder="اسم الفترة (مثال: 2026-Q1)" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <Input type="date" label="من" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} />
          <Input type="date" label="إلى" value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setFormOpen(false)}>إلغاء</Button>
            <Button onClick={submitCreate}>إنشاء</Button>
          </div>
        </div>
      </Modal>
    </Card>
  );
}
