'use client';
import RowActions from '@/components/shared/RowActions';
import { DATE_LOCALE, NUMBER_LOCALE } from '@/lib/format';

import { useCallback, useEffect, useState } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import Pagination, { PaginationState } from '@/components/shared/Pagination';
import { Modal } from '@/components/ui/modal';
import { paymentsApi } from '@/lib/api';
import toast from 'react-hot-toast';
import { ReceiptText, Undo2 } from 'lucide-react';

const methodLabels: Record<string, string> = {
  cash: 'نقدي',
  card: 'بطاقة',
  bank_transfer: 'تحويل بنكي',
  other: 'أخرى',
};

const fmt = (n: number) => Number(n ?? 0).toLocaleString(NUMBER_LOCALE, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

interface PaymentRow {
  _id: string;
  paymentNumber: string;
  receiptNumber?: string;
  status?: string;
  amount: number;
  method: string;
  receivedAt: string;
  invoice?: { invoiceNumber?: string };
  patient?: { user?: { name?: string }; mrn?: string };
  receivedBy?: { name?: string };
}

export default function PaymentsManager({ canReverse = false }: { canReverse?: boolean }) {
  const [rows, setRows] = useState<PaymentRow[]>([]);
  const [pagination, setPagination] = useState<PaginationState>({ page: 1, pages: 1, total: 0 });
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [methodFilter, setMethodFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [reverseTarget, setReverseTarget] = useState<PaymentRow | null>(null);
  const [reverseReason, setReverseReason] = useState('');

  const load = useCallback(() => {
    setLoading(true);
    const params: Record<string, string | number> = { page, limit: 20 };
    if (search.trim()) params.q = search.trim();
    if (methodFilter) params.method = methodFilter;
    if (statusFilter) params.status = statusFilter;
    paymentsApi.list(params)
      .then((res) => {
        setRows(res.data.payments || []);
        setPagination({
          page: res.data.pagination?.page || page,
          pages: res.data.pagination?.pages || 1,
          total: res.data.pagination?.total || 0,
        });
      })
      .catch(() => toast.error('تعذر تحميل التحصيلات'))
      .finally(() => setLoading(false));
  }, [page, search, methodFilter, statusFilter]);

  useEffect(() => { load(); }, [load]);

  const reverse = async () => {
    if (!reverseTarget) return;
    if (reverseReason.trim().length < 3) {
      toast.error('اكتب سبب عكس التحصيل');
      return;
    }
    try {
      await paymentsApi.reverse(reverseTarget._id, reverseReason.trim());
      toast.success('تم عكس التحصيل واستعادة رصيد الفاتورة');
      setReverseTarget(null);
      setReverseReason('');
      load();
    } catch (e: unknown) {
      const msg = (e as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(msg || 'تعذر عكس التحصيل');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Input
          placeholder="ابحث برقم الإيصال أو الدفعة..."
          value={search}
          onChange={(e) => { setSearch(e.target.value); setPage(1); }}
          className="max-w-xs"
        />
        <Select
          placeholder="كل الطرق"
          value={methodFilter}
          onChange={(e) => { setMethodFilter(e.target.value); setPage(1); }}
          options={[
            { value: '', label: 'كل الطرق' },
            ...Object.entries(methodLabels).map(([v, l]) => ({ value: v, label: l })),
          ]}
          className="max-w-[160px]"
        />
        <Select
          placeholder="كل الحالات"
          value={statusFilter}
          onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
          options={[
            { value: '', label: 'كل الحالات' },
            { value: 'completed', label: 'مكتمل' },
            { value: 'reversed', label: 'معكوس' },
          ]}
          className="max-w-[160px]"
        />
      </div>

      <Card>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-muted/40 text-muted-foreground">
                  <th className="p-3 text-right">رقم الإيصال</th>
                  <th className="p-3 text-right">الفاتورة</th>
                  <th className="p-3 text-right">المريض</th>
                  <th className="p-3 text-right">المبلغ</th>
                  <th className="p-3 text-right">الطريقة</th>
                  <th className="p-3 text-right">الحالة</th>
                  <th className="p-3 text-right">المستلم</th>
                  <th className="p-3 text-right">التاريخ</th>
                  <th className="p-3 text-right">إجراءات</th>
                </tr>
              </thead>
              <tbody>
                {loading && (
                  <tr><td colSpan={9} className="p-6 text-center text-muted-foreground">...جاري التحميل</td></tr>
                )}
                {!loading && rows.length === 0 && (
                  <tr><td colSpan={9} className="p-6 text-center text-muted-foreground">لا توجد تحصيلات</td></tr>
                )}
                {rows.map((p) => (
                  <tr key={p._id} className={`border-b last:border-0 hover:bg-muted/30 ${p.status === 'reversed' ? 'opacity-60' : ''}`}>
                    <td className="p-3 font-mono">{p.receiptNumber || p.paymentNumber}</td>
                    <td className="p-3 font-mono text-xs">{p.invoice?.invoiceNumber || '—'}</td>
                    <td className="p-3">{p.patient?.user?.name || '—'}</td>
                    <td className="p-3 font-semibold">{fmt(p.amount)}</td>
                    <td className="p-3">{methodLabels[p.method] || p.method}</td>
                    <td className="p-3">
                      {p.status === 'reversed'
                        ? <span className="px-2 py-1 rounded-full text-xs bg-red-100 text-red-700">معكوس</span>
                        : <span className="px-2 py-1 rounded-full text-xs bg-green-100 text-green-700">مكتمل</span>}
                    </td>
                    <td className="p-3">{p.receivedBy?.name || '—'}</td>
                    <td className="p-3 text-xs">{new Date(p.receivedAt).toLocaleDateString(DATE_LOCALE)}</td>
                    <td className="p-3 flex items-center gap-1"><RowActions>
                      {canReverse && p.status !== 'reversed' && (
                        <Button variant="ghost" size="sm" className="text-destructive" onClick={() => setReverseTarget(p)} title="عكس التحصيل">
                          <Undo2 className="h-4 w-4" />
                        </Button>
                      )}
                      <a href={`/receipts/${p._id}`} target="_blank" rel="noreferrer">
                        <Button variant="ghost" size="sm"><ReceiptText className="h-4 w-4" /></Button>
                      </a>
                    </RowActions></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <Pagination {...pagination} onChange={setPage} label="تحصيل" />

      {/* reversal modal — accounting correction, history stays immutable */}
      <Modal isOpen={!!reverseTarget} onClose={() => setReverseTarget(null)} title="عكس تحصيل">
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            سيتم عكس التحصيل {reverseTarget?.paymentNumber} واستعادة المبلغ إلى رصيد الفاتورة{' '}
            {reverseTarget?.invoice?.invoiceNumber || ''}. يبقى السجل محفوظاً مع تسجيل قيد عكسي في دفتر الحسابات.
          </p>
          <Input placeholder="سبب العكس (مطلوب)" value={reverseReason} onChange={(e) => setReverseReason(e.target.value)} />
          <Button variant="destructive" className="w-full" onClick={reverse}>تأكيد العكس</Button>
        </div>
      </Modal>
    </div>
  );
}
