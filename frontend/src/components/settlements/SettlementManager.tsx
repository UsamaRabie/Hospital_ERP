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
import { supplierSettlementApi, procurementApi } from '@/lib/api';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';
import { useAppSelector } from '@/hooks/redux';
import toast from 'react-hot-toast';
import {
  Handshake,
  PlusCircle,
  Send,
  CheckCircle,
  Banknote,
  Ban,
  RotateCcw,
} from 'lucide-react';

interface Settlement {
  _id: string;
  settlementNumber: string;
  supplier?: { name: string; _id: string };
  amount: number;
  paymentMethod: string;
  invoiceRefs?: string[];
  notes?: string;
  status: string;
  createdAt: string;
}

interface SupplierOption {
  _id: string;
  name: string;
}

const statusBadge = (s: string) => {
  const map: Record<string, { label: string; className: string }> = {
    draft: { label: 'مسودة', className: 'bg-slate-100 text-slate-700' },
    pending: { label: 'قيد المراجعة', className: 'bg-amber-100 text-amber-700' },
    approved: { label: 'موافق عليه', className: 'bg-blue-100 text-blue-700' },
    paid: { label: 'مدفوع', className: 'bg-green-100 text-green-700' },
    cancelled: { label: 'ملغي', className: 'bg-gray-100 text-gray-700' },
    reversed: { label: 'معكوس', className: 'bg-orange-100 text-orange-700' },
  };
  const info = map[s] || { label: s, className: 'bg-gray-100 text-gray-700' };
  return <Badge className={info.className}>{info.label}</Badge>;
};

const methodLabel = (m: string) => {
  const map: Record<string, string> = {
    cash: 'نقدي',
    bank_transfer: 'تحويل بنكي',
    check: 'شيك',
    card: 'بطاقة',
    other: 'أخرى',
  };
  return map[m] || m;
};

const fmt = (n: number) => Number(n ?? 0).toLocaleString(NUMBER_LOCALE, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const emptyForm = { supplierId: '', amount: '', paymentMethod: 'bank_transfer', invoiceRefs: '', notes: '' };

export default function SettlementManager() {
  const user = useAppSelector((s) => s.auth.user);
  const canCreate = hasPermission(user?.permissions, PERMISSIONS.SETTLEMENTS_CREATE);
  const canApprove = hasPermission(user?.permissions, PERMISSIONS.SETTLEMENTS_APPROVE);
  const canPay = hasPermission(user?.permissions, PERMISSIONS.SETTLEMENTS_PAY);
  const canCancel = hasPermission(user?.permissions, PERMISSIONS.SETTLEMENTS_CANCEL);
  const canReverse = hasPermission(user?.permissions, PERMISSIONS.SETTLEMENTS_REVERSE);

  const [rows, setRows] = useState<Settlement[]>([]);
  const [pagination, setPagination] = useState<PaginationState>({ page: 1, pages: 1, total: 0 });
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState('');
  const [supplierFilter, setSupplierFilter] = useState('');
  const [loading, setLoading] = useState(true);

  const [suppliers, setSuppliers] = useState<SupplierOption[]>([]);
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);

  const [cancelTarget, setCancelTarget] = useState<Settlement | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [reverseTarget, setReverseTarget] = useState<Settlement | null>(null);
  const [reverseReason, setReverseReason] = useState('');

  const load = useCallback(() => {
    setLoading(true);
    const params: Record<string, string | number> = { page, limit: 20 };
    if (statusFilter) params.status = statusFilter;
    if (supplierFilter) params.supplierId = supplierFilter;
    supplierSettlementApi.list(params)
      .then((res) => {
        setRows(res.data.settlements || []);
        setPagination({
          page: res.data.pagination?.page || page,
          pages: res.data.pagination?.pages || 1,
          total: res.data.pagination?.total || 0,
        });
      })
      .catch(() => toast.error('تعذر تحميل التسويات'))
      .finally(() => setLoading(false));
  }, [page, statusFilter, supplierFilter]);

  useEffect(() => { void load(); }, [load]);

  const loadSuppliers = useCallback(async () => {
    try {
      const res = await procurementApi.listSuppliers({ limit: 100 });
      setSuppliers(res.data.suppliers || []);
    } catch { /* empty */ }
  }, []);

  useEffect(() => { if (formOpen) void loadSuppliers(); }, [formOpen, loadSuppliers]);

  const submitCreate = async () => {
    if (!form.supplierId) return toast.error('اختر المورد');
    const amt = Number(form.amount);
    if (!Number.isFinite(amt) || amt <= 0) return toast.error('أدخل مبلغاً صحيحاً');
    try {
      await supplierSettlementApi.create({
        supplierId: form.supplierId,
        amount: amt,
        paymentMethod: form.paymentMethod,
        invoiceRefs: form.invoiceRefs.split(',').map((s) => s.trim()).filter(Boolean),
        notes: form.notes,
      });
      toast.success('تم إنشاء التسوية بنجاح');
      setFormOpen(false);
      setForm(emptyForm);
      void load();
    } catch (e: unknown) {
      const msg = (e as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(msg || 'خطأ في إنشاء التسوية');
    }
  };

  const handleSubmit = async (id: string) => {
    try {
      await supplierSettlementApi.submit(id);
      toast.success('تم تقديم التسوية للمراجعة');
      void load();
    } catch (e: unknown) {
      const msg = (e as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(msg || 'تعذر التقديم');
    }
  };

  const handleApprove = async (id: string) => {
    try {
      await supplierSettlementApi.approve(id);
      toast.success('تمت الموافقة على التسوية');
      void load();
    } catch (e: unknown) {
      const msg = (e as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(msg || 'تعذرت الموافقة');
    }
  };

  const handlePay = async (id: string) => {
    try {
      await supplierSettlementApi.pay(id);
      toast.success('تم تسجيل الدفع بنجاح');
      void load();
    } catch (e: unknown) {
      const msg = (e as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(msg || 'تعذر تسجيل الدفع');
    }
  };

  const handleCancel = async () => {
    if (!cancelTarget) return;
    if (cancelReason.trim().length < 3) return toast.error('اكتب سبب الإلغاء');
    try {
      await supplierSettlementApi.cancel(cancelTarget._id, cancelReason.trim());
      toast.success('تم إلغاء التسوية');
      setCancelTarget(null);
      setCancelReason('');
      void load();
    } catch (e: unknown) {
      const msg = (e as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(msg || 'تعذر الإلغاء');
    }
  };

  const handleReverse = async () => {
    if (!reverseTarget) return;
    if (reverseReason.trim().length < 3) return toast.error('اكتب سبب العكس');
    try {
      await supplierSettlementApi.reverse(reverseTarget._id, reverseReason.trim());
      toast.success('تم عكس التسوية بنجاح');
      setReverseTarget(null);
      setReverseReason('');
      void load();
    } catch (e: unknown) {
      const msg = (e as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(msg || 'تعذر عكس التسوية');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Select
          placeholder="كل الحالات"
          value={statusFilter}
          onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
          options={[
            { value: '', label: 'كل الحالات' },
            { value: 'draft', label: 'مسودة' },
            { value: 'pending', label: 'قيد المراجعة' },
            { value: 'approved', label: 'موافق عليه' },
            { value: 'paid', label: 'مدفوع' },
            { value: 'cancelled', label: 'ملغي' },
            { value: 'reversed', label: 'معكوس' },
          ]}
          className="max-w-[180px]"
        />
        {canCreate && (
          <Button onClick={() => { setForm(emptyForm); setFormOpen(true); }} className="mr-auto">
            <PlusCircle className="h-4 w-4 ml-1" /> تسوية جديدة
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
                  <th className="p-3 text-right">المورد</th>
                  <th className="p-3 text-right">المبلغ</th>
                  <th className="p-3 text-right">طريقة الدفع</th>
                  <th className="p-3 text-right">الحالة</th>
                  <th className="p-3 text-right">التاريخ</th>
                  <th className="p-3 text-right">إجراءات</th>
                </tr>
              </thead>
              <tbody>
                {loading && (
                  <tr><td colSpan={7} className="p-6 text-center text-muted-foreground">...جاري التحميل</td></tr>
                )}
                {!loading && rows.length === 0 && (
                  <tr><td colSpan={7} className="p-6 text-center text-muted-foreground">لا توجد تسويات مسجلة</td></tr>
                )}
                {rows.map((s) => (
                  <tr key={s._id} className="border-b last:border-0 hover:bg-muted/30">
                    <td className="p-3 font-mono">{s.settlementNumber}</td>
                    <td className="p-3">{s.supplier?.name || '—'}</td>
                    <td className="p-3 font-semibold">{fmt(s.amount)}</td>
                    <td className="p-3">{methodLabel(s.paymentMethod)}</td>
                    <td className="p-3">{statusBadge(s.status)}</td>
                    <td className="p-3">{new Date(s.createdAt).toLocaleDateString(DATE_LOCALE)}</td>
                    <td className="p-3"><RowActions>
                        {s.status === 'draft' && canCreate && (
                          <Button variant="ghost" size="sm" onClick={() => handleSubmit(s._id)} title="تقديم">
                            <Send className="h-3.5 w-3.5" />
                          </Button>
                        )}
                        {s.status === 'pending' && canApprove && (
                          <Button variant="ghost" size="sm" onClick={() => handleApprove(s._id)} title="موافقة">
                            <CheckCircle className="h-3.5 w-3.5 text-green-600" />
                          </Button>
                        )}
                        {s.status === 'approved' && canPay && (
                          <Button variant="ghost" size="sm" onClick={() => handlePay(s._id)} title="دفع">
                            <Banknote className="h-3.5 w-3.5 text-green-600" />
                          </Button>
                        )}
                        {['draft', 'pending'].includes(s.status) && canCancel && (
                          <Button variant="ghost" size="sm" onClick={() => setCancelTarget(s)} title="إلغاء">
                            <Ban className="h-3.5 w-3.5 text-red-600" />
                          </Button>
                        )}
                        {s.status === 'paid' && canReverse && (
                          <Button variant="ghost" size="sm" onClick={() => setReverseTarget(s)} title="عكس">
                            <RotateCcw className="h-3.5 w-3.5 text-orange-600" />
                          </Button>
                        )}
                      </RowActions>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <Pagination {...pagination} onChange={setPage} label="تسوية" />

      {/* Create Modal */}
      <Modal isOpen={formOpen} onClose={() => setFormOpen(false)} title="تسوية مورد جديدة" size="lg">
        <div className="space-y-4">
          <Select
            label="المورد"
            placeholder="اختر مورداً..."
            value={form.supplierId}
            onChange={(e) => setForm({ ...form, supplierId: e.target.value })}
            options={suppliers.map((s) => ({ value: s._id, label: s.name }))}
          />
          <Input type="number" min="0.01" step="0.01" placeholder="المبلغ" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
          <Select
            label="طريقة الدفع"
            value={form.paymentMethod}
            onChange={(e) => setForm({ ...form, paymentMethod: e.target.value })}
            options={[
              { value: 'cash', label: 'نقدي' },
              { value: 'bank_transfer', label: 'تحويل بنكي' },
              { value: 'check', label: 'شيك' },
              { value: 'card', label: 'بطاقة' },
              { value: 'other', label: 'أخرى' },
            ]}
          />
          <Input placeholder="أرقام الفواتير (مفصولة بفاصلة)" value={form.invoiceRefs} onChange={(e) => setForm({ ...form, invoiceRefs: e.target.value })} />
          <Input placeholder="ملاحظات" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setFormOpen(false)}>إلغاء</Button>
            <Button onClick={submitCreate}>إنشاء التسوية</Button>
          </div>
        </div>
      </Modal>

      {/* Cancel Modal */}
      <Modal isOpen={!!cancelTarget} onClose={() => { setCancelTarget(null); setCancelReason(''); }} title="إلغاء التسوية">
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            سيتم إلغاء التسوية <span className="font-semibold">{cancelTarget?.settlementNumber}</span>.
          </p>
          <Input placeholder="سبب الإلغاء (مطلوب)" value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => { setCancelTarget(null); setCancelReason(''); }}>إلغاء</Button>
            <Button variant="destructive" onClick={handleCancel}>تأكيد الإلغاء</Button>
          </div>
        </div>
      </Modal>

      {/* Reverse Modal */}
      <Modal isOpen={!!reverseTarget} onClose={() => { setReverseTarget(null); setReverseReason(''); }} title="عكس التسوية">
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            سيتم عكس التسوية <span className="font-semibold">{reverseTarget?.settlementNumber}</span> واستعادة المبلغ.
          </p>
          <Input placeholder="سبب العكس (مطلوب)" value={reverseReason} onChange={(e) => setReverseReason(e.target.value)} />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => { setReverseTarget(null); setReverseReason(''); }}>إلغاء</Button>
            <Button variant="destructive" onClick={handleReverse}>تأكيد العكس</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
