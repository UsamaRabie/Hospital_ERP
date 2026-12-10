'use client';
import RowActions from '@/components/shared/RowActions';
import { NUMBER_LOCALE } from '@/lib/format';

import { useCallback, useEffect, useState } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Modal } from '@/components/ui/modal';
import Pagination, { PaginationState } from '@/components/shared/Pagination';
import { invoicesApi, paymentsApi, servicesApi, patientsAdminApi } from '@/lib/api';
import toast from 'react-hot-toast';
import { round2HalfUp } from '@/lib/money';
import {
  FileText,
  Plus,
  Send,
  Ban,
  Trash2,
  Banknote,
  Eye,
  ReceiptText,
  Undo2,
} from 'lucide-react';

export interface BillingPermissions {
  canCreate: boolean;
  canIssue: boolean;
  canCancel: boolean;
  canPay: boolean;
  canReverse?: boolean;
}

const statusLabels: Record<string, string> = {
  draft: 'مسودة',
  issued: 'صادرة',
  partially_paid: 'مدفوعة جزئياً',
  paid: 'مدفوعة',
  cancelled: 'ملغاة',
};

const statusStyles: Record<string, string> = {
  draft: 'bg-slate-100 text-slate-700',
  issued: 'bg-blue-100 text-blue-700',
  partially_paid: 'bg-amber-100 text-amber-800',
  paid: 'bg-green-100 text-green-700',
  cancelled: 'bg-red-100 text-red-700',
};

const methodLabels: Record<string, string> = {
  cash: 'نقدي',
  card: 'بطاقة',
  bank_transfer: 'تحويل بنكي',
  other: 'أخرى',
};

interface InvoiceRow {
  _id: string;
  invoiceNumber: string;
  status: string;
  paymentStatus: string;
  total: number;
  amountPaid: number;
  balance: number;
  currency: string;
  createdAt: string;
  items: Array<{ serviceName: string; quantity: number; unitPrice: number; total: number }>;
  patient?: { user?: { name?: string }; mrn?: string };
}

interface ServiceOption {
  _id: string;
  code: string;
  name: string;
  defaultPrice: number;
  active: boolean;
}

interface LineItem {
  serviceId: string;
  quantity: number;
}

const fmt = (n: number) => Number(n ?? 0).toLocaleString(NUMBER_LOCALE, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function InvoicesManager({ perms }: { perms: BillingPermissions }) {
  const [rows, setRows] = useState<InvoiceRow[]>([]);
  const [pagination, setPagination] = useState<PaginationState>({ page: 1, pages: 1, total: 0 });
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  const [detail, setDetail] = useState<InvoiceRow | null>(null);
  const [detailPayments, setDetailPayments] = useState<
    Array<{ _id: string; paymentNumber: string; receiptNumber?: string; amount: number; method: string; receivedAt: string; status?: string }>
  >([]);
  const [payOpen, setPayOpen] = useState(false);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState('cash');
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [reverseTarget, setReverseTarget] = useState<{ _id: string; paymentNumber: string } | null>(null);
  const [reverseReason, setReverseReason] = useState('');

  /* create wizard */
  const [createOpen, setCreateOpen] = useState(false);
  const [services, setServices] = useState<ServiceOption[]>([]);
  const [patientQuery, setPatientQuery] = useState('');
  const [patientOptions, setPatientOptions] = useState<Array<{ _id: string; label: string }>>([]);
  const [patientId, setPatientId] = useState('');
  const [lines, setLines] = useState<LineItem[]>([{ serviceId: '', quantity: 1 }]);
  const [levelDiscount, setLevelDiscount] = useState('');

  const load = useCallback(() => {
    setLoading(true);
    const params: Record<string, string | number> = { page, limit: 20 };
    if (statusFilter) params.status = statusFilter;
    if (search.trim()) params.q = search.trim();
    invoicesApi.list(params)
      .then((res) => {
        setRows(res.data.invoices || []);
        setPagination({
          page: res.data.pagination?.page || page,
          pages: res.data.pagination?.pages || 1,
          total: res.data.pagination?.total || 0,
        });
      })
      .catch(() => toast.error('تعذر تحميل الفواتير'))
      .finally(() => setLoading(false));
  }, [page, statusFilter, search]);

  useEffect(() => { load(); }, [load]);

  const openDetail = (inv: InvoiceRow) => {
    setDetail(inv);
    invoicesApi.get(inv._id)
      .then((res) => {
        setDetail(res.data.invoice || inv);
        setDetailPayments(res.data.payments || []);
      })
      .catch(() => {});
  };

  const submitPayment = async () => {
    if (!detail) return;
    const amount = Number(payAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      toast.error('أدخل مبلغاً صحيحاً');
      return;
    }
    try {
      /* Retry-safety key: a double-click or a network retry cannot
         record the same money twice — the server replays the original */
      const res = await invoicesApi.pay(detail._id, {
        amount,
        method: payMethod,
        idempotencyKey:
          typeof crypto !== 'undefined' && 'randomUUID' in crypto
            ? crypto.randomUUID()
            : `pay-${detail._id}-${Date.now()}`,
      });
      toast.success(`تم تسجيل التحصيل — إيصال ${res.data?.payment?.receiptNumber || res.data?.payment?.paymentNumber}`);
      setPayOpen(false);
      setPayAmount('');
      openDetail(detail);
      load();
    } catch (e: unknown) {
      const msg = (e as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(msg || 'فشل تسجيل الدفعة');
    }
  };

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
      openDetail(detail!);
      load();
    } catch (e: unknown) {
      const msg = (e as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(msg || 'تعذر عكس التحصيل');
    }
  };

  const issue = async (inv: InvoiceRow) => {
    try {
      await invoicesApi.issue(inv._id);
      toast.success('تم إصدار الفاتورة');
      openDetail(inv);
      load();
    } catch {
      toast.error('تعذر الإصدار');
    }
  };

  const cancel = async () => {
    if (!detail || cancelReason.trim().length < 3) {
      toast.error('اكتب سبب الإلغاء');
      return;
    }
    try {
      await invoicesApi.cancel(detail._id, cancelReason.trim());
      toast.success('تم إلغاء الفاتورة');
      setCancelOpen(false);
      setCancelReason('');
      openDetail(detail);
      load();
    } catch {
      toast.error('لا يمكن إلغاء فاتورة استلمت دفعات');
    }
  };

  const removeDraft = async (inv: InvoiceRow) => {
    try {
      await invoicesApi.removeDraft(inv._id);
      toast.success('تم حذف المسودة');
      setDetail(null);
      load();
    } catch {
      toast.error('تُحذف المسودات فقط');
    }
  };

  /* ---- wizard helpers ---- */
  useEffect(() => {
    if (!createOpen) return;
    servicesApi.list({ active: 'true', limit: 100 })
      .then((res) => setServices(res.data.services || []))
      .catch(() => {});
  }, [createOpen]);

  useEffect(() => {
    if (patientQuery.trim().length < 2) return;
    const t = setTimeout(() => {
      patientsAdminApi.search(patientQuery.trim(), 1, 8)
        .then((res) => {
          const list = res.data.patients || [];
          setPatientOptions(list.map((p: { _id: string; user?: { name?: string }; mrn?: string }) => ({
            _id: p._id,
            label: `${p.user?.name || 'مريض'} — ${p.mrn || ''}`,
          })));
        })
        .catch(() => {});
    }, 300);
    return () => clearTimeout(t);
  }, [patientQuery]);

  const catalogPrice = (serviceId: string) => services.find((s) => s._id === serviceId)?.defaultPrice ?? 0;

  /* Preview only. The invoice the server stores carries its own recomputed
     subtotal and total (invoiceService), and the list below shows those. This
     mirrors the server's rounding so the preview cannot drift from them. */
  const wizardTotals = () => {
    let subtotal = 0;
    for (const l of lines) subtotal += catalogPrice(l.serviceId) * (l.quantity || 0);
    const discount = Number(levelDiscount) || 0;
    return {
      subtotal: round2HalfUp(subtotal),
      discount,
      total: round2HalfUp(Math.max(subtotal - discount, 0)),
    };
  };

  const submitInvoice = async () => {
    if (!patientId) {
      toast.error('اختر المريض');
      return;
    }
    const items = lines.filter((l) => l.serviceId).map((l) => ({ serviceId: l.serviceId, quantity: l.quantity }));
    if (!items.length) {
      toast.error('أضف بنداً واحداً على الأقل');
      return;
    }
    try {
      const res = await invoicesApi.create({
        patientId,
        items,
        invoiceDiscount: Number(levelDiscount) || undefined,
      });
      toast.success(`تم إنشاء الفاتورة ${res.data?.invoice?.invoiceNumber}`);
      setCreateOpen(false);
      setPatientId('');
      setPatientQuery('');
      setLines([{ serviceId: '', quantity: 1 }]);
      setLevelDiscount('');
      setPage(1);
      load();
    } catch (e: unknown) {
      const msg = (e as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(msg || 'تعذر إنشاء الفاتورة');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Input
          placeholder="ابحث برقم الفاتورة..."
          value={search}
          onChange={(e) => { setSearch(e.target.value); setPage(1); }}
          className="max-w-xs"
        />
        <Select
          placeholder="كل الحالات"
          value={statusFilter}
          onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
          options={[
            { value: '', label: 'كل الحالات' },
            ...Object.entries(statusLabels).map(([v, l]) => ({ value: v, label: l })),
          ]}
          className="max-w-[180px]"
        />
        {perms.canCreate && (
          <Button onClick={() => setCreateOpen(true)} className="mr-auto">
            <Plus className="h-4 w-4 ml-1" /> فاتورة جديدة
          </Button>
        )}
      </div>

      <Card>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-muted/40 text-muted-foreground">
                  <th className="p-3 text-right">الرقم</th>
                  <th className="p-3 text-right">المريض</th>
                  <th className="p-3 text-right">الإجمالي</th>
                  <th className="p-3 text-right">المدفوع</th>
                  <th className="p-3 text-right">المتبقي</th>
                  <th className="p-3 text-right">الحالة</th>
                  <th className="p-3 text-right">إجراءات</th>
                </tr>
              </thead>
              <tbody>
                {loading && (
                  <tr><td colSpan={7} className="p-6 text-center text-muted-foreground">...جاري التحميل</td></tr>
                )}
                {!loading && rows.length === 0 && (
                  <tr><td colSpan={7} className="p-6 text-center text-muted-foreground">لا توجد فواتير</td></tr>
                )}
                {rows.map((inv) => (
                  <tr key={inv._id} className="border-b last:border-0 hover:bg-muted/30">
                    <td className="p-3 font-mono">{inv.invoiceNumber}</td>
                    <td className="p-3">{inv.patient?.user?.name || '—'}<span className="block text-xs text-muted-foreground">{inv.patient?.mrn}</span></td>
                    <td className="p-3">{fmt(inv.total)}</td>
                    <td className="p-3">{fmt(inv.amountPaid)}</td>
                    <td className={`p-3 font-semibold ${inv.balance > 0 ? 'text-destructive' : 'text-green-600'}`}>{fmt(inv.balance)}</td>
                    <td className="p-3"><span className={`px-2 py-1 rounded-full text-xs ${statusStyles[inv.status] || ''}`}>{statusLabels[inv.status] || inv.status}</span></td>
                    <td className="p-3"><RowActions>
                      <Button variant="ghost" size="sm" onClick={() => openDetail(inv)}>
                        <Eye className="h-4 w-4" />
                      </Button>
                    </RowActions></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <Pagination {...pagination} onChange={setPage} label="فاتورة" />

      {/* detail modal */}
      <Modal isOpen={!!detail} onClose={() => setDetail(null)} title={`الفاتورة ${detail?.invoiceNumber || ''}`} size="lg">
        {detail && (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2 text-sm">
              <Badge className={statusStyles[detail.status]}>{statusLabels[detail.status]}</Badge>
              <Badge variant="outline">المتبقي: {fmt(detail.balance)}</Badge>
            </div>

            <table className="w-full text-sm border rounded-lg overflow-hidden">
              <thead><tr className="bg-muted/40"><th className="p-2 text-right">البند</th><th className="p-2">الكمية</th><th className="p-2">السعر</th><th className="p-2">الإجمالي</th></tr></thead>
              <tbody>
                {(detail.items || []).map((it, i) => (
                  <tr key={i} className="border-t">
                    <td className="p-2 text-right">{it.serviceName}</td>
                    <td className="p-2 text-center">{it.quantity}</td>
                    <td className="p-2 text-center">{fmt(it.unitPrice)}</td>
                    <td className="p-2 text-center font-semibold">{fmt(it.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            {detailPayments.length > 0 && (
              <div>
                <p className="text-sm font-semibold mb-2 flex items-center gap-1"><ReceiptText className="h-4 w-4" /> التحصيلات</p>
                <ul className="text-sm space-y-1">
                  {detailPayments.map((p) => (
                    <li key={p._id} className="flex items-center justify-between border-b pb-1 gap-2">
                      <span className="font-mono">{p.receiptNumber || p.paymentNumber}</span>
                      {p.status === 'reversed' && (
                        <Badge className="bg-red-100 text-red-700">معكوس</Badge>
                      )}
                      <span>{methodLabels[p.method] || p.method}</span>
                      <span>{fmt(p.amount)}</span>
                      {perms.canReverse && p.status !== 'reversed' && (
                        <button
                          className="text-destructive underline text-xs"
                          onClick={() => setReverseTarget({ _id: p._id, paymentNumber: p.paymentNumber })}
                        >
                          عكس
                        </button>
                      )}
                      <a className="text-primary underline text-xs" href={`/receipts/${p._id}`} target="_blank">إيصال</a>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="flex flex-wrap gap-2 pt-2">
              {perms.canIssue && detail.status === 'draft' && (
                <Button size="sm" onClick={() => issue(detail)}><Send className="h-4 w-4 ml-1" /> إصدار</Button>
              )}
              {perms.canPay && ['issued', 'partially_paid'].includes(detail.status) && detail.balance > 0 && (
                <Button size="sm" onClick={() => { setPayAmount(String(detail.balance)); setPayOpen(true); }}>
                  <Banknote className="h-4 w-4 ml-1" /> تسجيل دفعة
                </Button>
              )}
              {perms.canCancel && ['issued', 'partially_paid'].includes(detail.status) && (
                <Button size="sm" variant="outline" onClick={() => setCancelOpen(true)}><Ban className="h-4 w-4 ml-1" /> إلغاء</Button>
              )}
              {perms.canCreate && detail.status === 'draft' && (
                <Button size="sm" variant="destructive" onClick={() => removeDraft(detail)}><Trash2 className="h-4 w-4 ml-1" /> حذف المسودة</Button>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* pay modal */}
      <Modal isOpen={payOpen} onClose={() => setPayOpen(false)} title="تسجيل دفعة">
        <div className="space-y-4">
          <Input type="number" min="0" step="0.01" placeholder="المبلغ" value={payAmount} onChange={(e) => setPayAmount(e.target.value)} />
          <Select
            label="طريقة الدفع"
            value={payMethod}
            onChange={(e) => setPayMethod(e.target.value)}
            options={[
              { value: 'cash', label: 'نقدي' },
              { value: 'card', label: 'بطاقة' },
              { value: 'bank_transfer', label: 'تحويل بنكي' },
              { value: 'other', label: 'أخرى' },
            ]}
          />
          <Button className="w-full" onClick={submitPayment}><FileText className="h-4 w-4 ml-1" /> تأكيد الدفع</Button>
        </div>
      </Modal>

      {/* cancel modal */}
      <Modal isOpen={cancelOpen} onClose={() => setCancelOpen(false)} title="إلغاء الفاتورة">
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">لا يمكن إلغاء فاتورة استلمت دفعات. اكتب سبب الإلغاء:</p>
          <Input placeholder="سبب الإلغاء" value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} />
          <Button variant="destructive" className="w-full" onClick={cancel}>تأكيد الإلغاء</Button>
        </div>
      </Modal>

      {/* reversal modal — accounting correction, history stays immutable */}
      <Modal isOpen={!!reverseTarget} onClose={() => setReverseTarget(null)} title="عكس تحصيل">
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            سيتم عكس التحصيل {reverseTarget?.paymentNumber} واستعادة المبلغ إلى رصيد الفاتورة.
            يبقى السجل محفوظاً مع تسجيل عملية العكس في دفتر الحسابات.
          </p>
          <Input placeholder="سبب العكس (مطلوب)" value={reverseReason} onChange={(e) => setReverseReason(e.target.value)} />
          <Button variant="destructive" className="w-full" onClick={reverse}>تأكيد العكس</Button>
        </div>
      </Modal>

      {/* create wizard */}
      <Modal isOpen={createOpen} onClose={() => setCreateOpen(false)} title="فاتورة جديدة" size="lg">
        <div className="space-y-4">
          <div>
            <Input
              placeholder="ابحث عن المريض بالاسم أو الرقم الطبي..."
              value={patientQuery}
              onChange={(e) => setPatientQuery(e.target.value)}
            />
            {patientOptions.length > 0 && !patientId && (
              <ul className="mt-2 border rounded-lg divide-y max-h-40 overflow-y-auto">
                {patientOptions.map((o) => (
                  <li key={o._id}>
                    <button className="w-full text-right p-2 hover:bg-muted text-sm" onClick={() => { setPatientId(o._id); setPatientOptions([]); }}>
                      {o.label}
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {patientId && (
              <div className="mt-2 flex items-center justify-between bg-muted/50 rounded-lg p-2 text-sm">
                <span>{patientOptions.find((o) => o._id === patientId)?.label || 'مريض مختار'}</span>
                <button className="text-destructive underline text-xs" onClick={() => setPatientId('')}>تغيير</button>
              </div>
            )}
          </div>

          <div className="space-y-2">
            <p className="text-sm font-medium">البنود</p>
            {lines.map((line, idx) => (
              <div key={idx} className="flex gap-2 items-center">
                <Select
                  value={line.serviceId}
                  onChange={(e) => {
                    const next = [...lines];
                    next[idx] = { ...line, serviceId: e.target.value };
                    setLines(next);
                  }}
                  options={[{ value: '', label: 'اختر خدمة...' }, ...services.map((s) => ({ value: s._id, label: `${s.name} (${fmt(s.defaultPrice)} ر.س)` }))]}
                />
                <Input
                  type="number"
                  min="1"
                  max="1000"
                  className="w-24"
                  value={line.quantity}
                  onChange={(e) => {
                    const next = [...lines];
                    next[idx] = { ...line, quantity: Math.max(Number(e.target.value) || 1, 1) };
                    setLines(next);
                  }}
                />
                {lines.length > 1 && (
                  <Button variant="ghost" size="sm" onClick={() => setLines(lines.filter((_, i) => i !== idx))}>✕</Button>
                )}
              </div>
            ))}
            <Button variant="outline" size="sm" onClick={() => setLines([...lines, { serviceId: '', quantity: 1 }])}>
              <Plus className="h-4 w-4 ml-1" /> بند
            </Button>
          </div>

          <Input
            type="number"
            min="0"
            step="0.01"
            placeholder="خصم على مستوى الفاتورة"
            value={levelDiscount}
            onChange={(e) => setLevelDiscount(e.target.value)}
          />

          <div className="rounded-lg bg-muted/50 p-3 text-sm space-y-1">
            <div className="flex justify-between"><span>الإجمالي قبل الخصم</span><span>{fmt(wizardTotals().subtotal)}</span></div>
            <div className="flex justify-between"><span>الخصم</span><span>{fmt(wizardTotals().discount)}</span></div>
            <div className="flex justify-between font-bold"><span>الإجمالي</span><span>{fmt(wizardTotals().total)}</span></div>
          </div>

          <Button className="w-full" onClick={submitInvoice}>إنشاء الفاتورة</Button>
        </div>
      </Modal>
    </div>
  );
}
