'use client';
import RowActions from '@/components/shared/RowActions';
import { DATE_LOCALE, NUMBER_LOCALE } from '@/lib/format';

import { useCallback, useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Modal } from '@/components/ui/modal';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import Pagination, { PaginationState } from '@/components/shared/Pagination';
import { treasuryApi } from '@/lib/api';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';
import { useAppSelector } from '@/hooks/redux';
import toast from 'react-hot-toast';
import { ArrowLeftRight, RotateCcw, Filter } from 'lucide-react';

interface Movement {
  _id: string;
  movementNumber: string;
  movementType: string;
  drawer?: { drawerNumber: string; drawerName: string };
  amount: number;
  currency?: string;
  description?: string;
  status: string;
  createdAt: string;
}

const typeBadge = (t: string) => {
  const map: Record<string, { label: string; className: string }> = {
    cash_in: { label: 'إدخال نقدي', className: 'bg-green-100 text-green-700' },
    cash_out: { label: 'إخراج نقدي', className: 'bg-red-100 text-red-700' },
    transfer_in: { label: 'تحويل وارد', className: 'bg-blue-100 text-blue-700' },
    transfer_out: { label: 'تحويل صادر', className: 'bg-orange-100 text-orange-700' },
    adjustment: { label: 'تسوية', className: 'bg-purple-100 text-purple-700' },
    refund: { label: 'مرتجع', className: 'bg-amber-100 text-amber-700' },
  };
  const info = map[t] || { label: t, className: 'bg-gray-100 text-gray-700' };
  return <Badge className={info.className}>{info.label}</Badge>;
};

const statusBadge = (s: string) => {
  const map: Record<string, { label: string; variant: 'default' | 'secondary' | 'destructive' | 'outline' }> = {
    completed: { label: 'مكتمل', variant: 'default' },
    reversed: { label: 'معكوس', variant: 'destructive' },
    pending: { label: 'قيد الانتظار', variant: 'secondary' },
  };
  const info = map[s] || { label: s, variant: 'secondary' as const };
  return <Badge variant={info.variant}>{info.label}</Badge>;
};

export default function MovementList() {
  const user = useAppSelector((s) => s.auth.user);
  const canReverse = hasPermission(user?.permissions, PERMISSIONS.TREASURY_RECORD_MOVEMENT);
  const canView = hasPermission(user?.permissions, PERMISSIONS.TREASURY_VIEW);

  const [rows, setRows] = useState<Movement[]>([]);
  const [pagination, setPagination] = useState<PaginationState>({ page: 1, pages: 1, total: 0 });
  const [page, setPage] = useState(1);
  const [drawerFilter, setDrawerFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [loading, setLoading] = useState(true);

  const [reverseTarget, setReverseTarget] = useState<Movement | null>(null);
  const [reverseReason, setReverseReason] = useState('');

  const load = useCallback(() => {
    setLoading(true);
    const params: Record<string, string | number> = { page, limit: 20 };
    if (drawerFilter) params.drawerId = drawerFilter;
    if (typeFilter) params.movementType = typeFilter;
    if (dateFrom) params.dateFrom = dateFrom;
    if (dateTo) params.dateTo = dateTo;
    treasuryApi.listMovements(params)
      .then((res) => {
        setRows(res.data.movements || []);
        setPagination({
          page: res.data.pagination?.page || page,
          pages: res.data.pagination?.pages || 1,
          total: res.data.pagination?.total || 0,
        });
      })
      .catch(() => toast.error('تعذر تحميل الحركات'))
      .finally(() => setLoading(false));
  }, [page, drawerFilter, typeFilter, dateFrom, dateTo]);

  useEffect(() => { void load(); }, [load]);

  const submitReverse = async () => {
    if (!reverseTarget) return;
    if (reverseReason.trim().length < 3) return toast.error('اكتب سبب العكس (٣ أحرف على الأقل)');
    try {
      await treasuryApi.reverseMovement(reverseTarget._id, reverseReason.trim());
      toast.success('تم عكس الحركة بنجاح');
      setReverseTarget(null);
      setReverseReason('');
      void load();
    } catch (e: unknown) {
      const msg = (e as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(msg || 'تعذر عكس الحركة');
    }
  };

  const fmt = (n: number) => Number(n ?? 0).toLocaleString(NUMBER_LOCALE, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  if (!canView) return null;

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle className="text-base flex items-center gap-2">
          <ArrowLeftRight className="h-5 w-5 text-primary" /> حركات الخزينة
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="flex flex-wrap gap-3 mb-4">
          <Select
            placeholder="كل الأنواع"
            value={typeFilter}
            onChange={(e) => { setTypeFilter(e.target.value); setPage(1); }}
            options={[
              { value: '', label: 'كل الأنواع' },
              { value: 'cash_in', label: 'إدخال نقدي' },
              { value: 'cash_out', label: 'إخراج نقدي' },
              { value: 'transfer_in', label: 'تحويل وارد' },
              { value: 'transfer_out', label: 'تحويل صادر' },
              { value: 'adjustment', label: 'تسوية' },
              { value: 'refund', label: 'مرتجع' },
            ]}
            className="max-w-[180px]"
          />
          <Input type="date" value={dateFrom} onChange={(e) => { setDateFrom(e.target.value); setPage(1); }} className="max-w-[180px]" placeholder="من تاريخ" />
          <Input type="date" value={dateTo} onChange={(e) => { setDateTo(e.target.value); setPage(1); }} className="max-w-[180px]" placeholder="إلى تاريخ" />
        </div>

        {loading ? (
          <div className="py-12 text-center text-muted-foreground">جارٍ التحميل...</div>
        ) : rows.length === 0 ? (
          <div className="py-12 text-center text-muted-foreground">لا توجد حركات مسجلة</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-muted-foreground">
                  <th className="text-right py-2 px-3 font-medium">رقم الحركة</th>
                  <th className="text-right py-2 px-3 font-medium">النوع</th>
                  <th className="text-right py-2 px-3 font-medium">الخزنة</th>
                  <th className="text-right py-2 px-3 font-medium">المبلغ</th>
                  <th className="text-right py-2 px-3 font-medium">التاريخ</th>
                  <th className="text-right py-2 px-3 font-medium">الحالة</th>
                  <th className="text-right py-2 px-3 font-medium">إجراءات</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((m) => (
                  <tr key={m._id} className="border-b hover:bg-muted/30">
                    <td className="py-2 px-3 font-mono">{m.movementNumber}</td>
                    <td className="py-2 px-3">{typeBadge(m.movementType)}</td>
                    <td className="py-2 px-3">{m.drawer?.drawerName || '—'}</td>
                    <td className={`py-2 px-3 font-semibold ${m.movementType === 'cash_out' || m.movementType === 'transfer_out' ? 'text-red-600' : 'text-green-600'}`}>
                      {m.movementType === 'cash_out' || m.movementType === 'transfer_out' ? '-' : '+'}{fmt(m.amount)}
                    </td>
                    <td className="py-2 px-3">{new Date(m.createdAt).toLocaleDateString(DATE_LOCALE)}</td>
                    <td className="py-2 px-3">{statusBadge(m.status)}</td>
                    <td className="py-2 px-3"><RowActions>
                      {canReverse && m.status === 'completed' && (
                        <Button variant="ghost" size="sm" onClick={() => setReverseTarget(m)}>
                          <RotateCcw className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </RowActions></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <Pagination {...pagination} onChange={setPage} label="حركة" />
      </CardContent>

      <Modal isOpen={!!reverseTarget} onClose={() => { setReverseTarget(null); setReverseReason(''); }} title="عكس الحركة">
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            سيتم عكس الحركة <span className="font-semibold">{reverseTarget?.movementNumber}</span> واستعادة المبلغ.
          </p>
          <Input placeholder="سبب العكس (مطلوب)" value={reverseReason} onChange={(e) => setReverseReason(e.target.value)} />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => { setReverseTarget(null); setReverseReason(''); }}>إلغاء</Button>
            <Button variant="destructive" onClick={submitReverse}>تأكيد العكس</Button>
          </div>
        </div>
      </Modal>
    </Card>
  );
}
