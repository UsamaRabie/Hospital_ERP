'use client';
import RowActions from '@/components/shared/RowActions';
import { DATE_LOCALE, NUMBER_LOCALE } from '@/lib/format';

import { useCallback, useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Modal } from '@/components/ui/modal';
import { Input } from '@/components/ui/input';
import Pagination, { PaginationState } from '@/components/shared/Pagination';
import { treasuryApi } from '@/lib/api';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';
import { useAppSelector } from '@/hooks/redux';
import toast from 'react-hot-toast';
import { CalendarCheck, PlusCircle, Eye, CheckCircle } from 'lucide-react';

interface DailyClose {
  _id: string;
  closeDate: string;
  status: string;
  totalRevenue: number;
  totalExpenses: number;
  cashVariance: number;
  actualCash?: number;
  expectedCash?: number;
  closedBy?: { name: string };
  reviewedBy?: { name: string };
  createdAt: string;
}

const statusBadge = (s: string) => {
  const map: Record<string, { label: string; variant: 'default' | 'secondary' | 'destructive' | 'outline' }> = {
    open: { label: 'مفتوح', variant: 'default' },
    closed: { label: 'مغلق', variant: 'secondary' },
    reviewed: { label: 'تمت المراجعة', variant: 'outline' },
  };
  const info = map[s] || { label: s, variant: 'secondary' as const };
  return <Badge variant={info.variant}>{info.label}</Badge>;
};

const fmt = (n: number) => Number(n ?? 0).toLocaleString(NUMBER_LOCALE, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function DailyCloseManager() {
  const user = useAppSelector((s) => s.auth.user);
  const canManage = hasPermission(user?.permissions, PERMISSIONS.TREASURY_DAILY_CLOSE);

  const [rows, setRows] = useState<DailyClose[]>([]);
  const [pagination, setPagination] = useState<PaginationState>({ page: 1, pages: 1, total: 0 });
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);

  const [closeTarget, setCloseTarget] = useState<DailyClose | null>(null);
  const [actualCash, setActualCash] = useState('');

  const load = useCallback(() => {
    setLoading(true);
    treasuryApi.listDailyCloses({ page, limit: 20 })
      .then((res) => {
        setRows(res.data.closes || []);
        setPagination({
          page: res.data.pagination?.page || page,
          pages: res.data.pagination?.pages || 1,
          total: res.data.pagination?.total || 0,
        });
      })
      .catch(() => toast.error('تعذر تحميل الإغلاق اليومي'))
      .finally(() => setLoading(false));
  }, [page]);

  useEffect(() => { void load(); }, [load]);

  const handleCreate = async () => {
    try {
      await treasuryApi.createDailyClose({});
      toast.success('تم إنشاء سجل الإغلاق اليومي');
      void load();
    } catch (e: unknown) {
      const msg = (e as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(msg || 'خطأ في إنشاء سجل الإغلاق');
    }
  };

  const submitClose = async () => {
    if (!closeTarget) return;
    const cash = Number(actualCash);
    if (!Number.isFinite(cash) || cash < 0) return toast.error('أدخل النقد الفعلي بشكل صحيح');
    try {
      await treasuryApi.closeDay(closeTarget._id, { actualCash: cash });
      toast.success('تم إغلاق اليوم بنجاح');
      setCloseTarget(null);
      setActualCash('');
      void load();
    } catch (e: unknown) {
      const msg = (e as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(msg || 'خطأ في إغلاق اليوم');
    }
  };

  const handleReview = async (id: string) => {
    try {
      await treasuryApi.reviewDailyClose(id);
      toast.success('تمت مراجعة الإغلاق اليومي');
      void load();
    } catch (e: unknown) {
      const msg = (e as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(msg || 'خطأ في المراجعة');
    }
  };

  if (!canManage) return null;

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle className="text-base flex items-center gap-2">
          <CalendarCheck className="h-5 w-5 text-primary" /> الإغلاق المالي اليومي
        </CardTitle>
        <Button size="sm" onClick={handleCreate}>
          <PlusCircle className="h-4 w-4 mr-1" /> سجل جديد
        </Button>
      </CardHeader>
      <CardContent>
        {loading ? (
          <div className="py-12 text-center text-muted-foreground">جارٍ التحميل...</div>
        ) : rows.length === 0 ? (
          <div className="py-12 text-center text-muted-foreground">لا توجد سجلات إغلاق يومي</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-muted-foreground">
                  <th className="text-right py-2 px-3 font-medium">التاريخ</th>
                  <th className="text-right py-2 px-3 font-medium">الحالة</th>
                  <th className="text-right py-2 px-3 font-medium">إجمالي الإيرادات</th>
                  <th className="text-right py-2 px-3 font-medium">إجمالي المصروفات</th>
                  <th className="text-right py-2 px-3 font-medium">فرق النقد</th>
                  <th className="text-right py-2 px-3 font-medium">أغلقه</th>
                  <th className="text-right py-2 px-3 font-medium">إجراءات</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r._id} className="border-b hover:bg-muted/30">
                    <td className="py-2 px-3">{new Date(r.closeDate).toLocaleDateString(DATE_LOCALE)}</td>
                    <td className="py-2 px-3">{statusBadge(r.status)}</td>
                    <td className="py-2 px-3 text-green-600">{fmt(r.totalRevenue)}</td>
                    <td className="py-2 px-3 text-red-600">{fmt(r.totalExpenses)}</td>
                    <td className="py-2 px-3">
                      <span className={r.cashVariance === 0 ? 'text-green-600' : r.cashVariance > 0 ? 'text-blue-600' : 'text-red-600'}>
                        {r.cashVariance >= 0 ? '+' : ''}{fmt(r.cashVariance)}
                      </span>
                    </td>
                    <td className="py-2 px-3">{r.closedBy?.name || '—'}</td>
                    <td className="py-2 px-3"><RowActions>
                        {r.status === 'open' && (
                          <Button variant="ghost" size="sm" onClick={() => setCloseTarget(r)}>
                            <CheckCircle className="h-3.5 w-3.5" />
                          </Button>
                        )}
                        {r.status === 'closed' && !r.reviewedBy && (
                          <Button variant="ghost" size="sm" onClick={() => handleReview(r._id)}>
                            <Eye className="h-3.5 w-3.5" />
                          </Button>
                        )}
                      </RowActions>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <Pagination {...pagination} onChange={setPage} label="سجل" />
      </CardContent>

      <Modal isOpen={!!closeTarget} onClose={() => { setCloseTarget(null); setActualCash(''); }} title="إغلاق اليوم">
        <div className="space-y-4">
          {closeTarget && (
            <div className="text-sm space-y-1">
              <p>التاريخ: <span className="font-semibold">{new Date(closeTarget.closeDate).toLocaleDateString(DATE_LOCALE)}</span></p>
              <p>إجمالي الإيرادات: <span className="text-green-600 font-semibold">{fmt(closeTarget.totalRevenue)}</span></p>
              <p>إجمالي المصروفات: <span className="text-red-600 font-semibold">{fmt(closeTarget.totalExpenses)}</span></p>
            </div>
          )}
          <Input type="number" min="0" step="0.01" placeholder="النقد الفعلي في الخزنة" value={actualCash} onChange={(e) => setActualCash(e.target.value)} />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => { setCloseTarget(null); setActualCash(''); }}>إلغاء</Button>
            <Button onClick={submitClose}>تأكيد الإغلاق</Button>
          </div>
        </div>
      </Modal>
    </Card>
  );
}
