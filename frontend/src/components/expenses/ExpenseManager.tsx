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
import { expenseApi } from '@/lib/api';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';
import { useAppSelector } from '@/hooks/redux';
import toast from 'react-hot-toast';
import {
  Receipt,
  PlusCircle,
  Send,
  CheckCircle,
  Ban,
  Banknote,
  RotateCcw,
} from 'lucide-react';

interface Expense {
  _id: string;
  expenseNumber: string;
  title: string;
  category: string;
  totalAmount: number;
  taxAmount?: number;
  status: string;
  requestedBy?: { name: string };
  paymentMethod?: string;
  priority?: string;
  notes?: string;
  createdAt: string;
}

const statusBadge = (s: string) => {
  const map: Record<string, { label: string; className: string }> = {
    draft: { label: 'مسودة', className: 'bg-slate-100 text-slate-700' },
    pending: { label: 'قيد المراجعة', className: 'bg-amber-100 text-amber-700' },
    approved: { label: 'موافق عليه', className: 'bg-blue-100 text-blue-700' },
    paid: { label: 'مدفوع', className: 'bg-green-100 text-green-700' },
    rejected: { label: 'مرفوض', className: 'bg-red-100 text-red-700' },
    reversed: { label: 'معكوس', className: 'bg-orange-100 text-orange-700' },
  };
  const info = map[s] || { label: s, className: 'bg-gray-100 text-gray-700' };
  return <Badge className={info.className}>{info.label}</Badge>;
};

const categoryBadge = (c: string) => {
  const map: Record<string, string> = {
    rent: 'إيجار',
    utilities: 'مرافق',
    salaries: 'رواتب',
    supplies: 'مستلزمات',
    maintenance: 'صيانة',
    marketing: 'تسويق',
    travel: 'سفر',
    insurance: 'تأمين',
    other: 'أخرى',
  };
  return <Badge variant="outline">{map[c] || c}</Badge>;
};

const fmt = (n: number) => Number(n ?? 0).toLocaleString(NUMBER_LOCALE, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const emptyForm = {
  title: '',
  category: 'supplies',
  amount: '',
  taxAmount: '',
  paymentMethod: 'cash',
  priority: 'medium',
  notes: '',
};

export default function ExpenseManager() {
  const user = useAppSelector((s) => s.auth.user);
  const canSubmit = hasPermission(user?.permissions, PERMISSIONS.EXPENSES_SUBMIT);
  const canApprove = hasPermission(user?.permissions, PERMISSIONS.EXPENSES_APPROVE);
  const canReject = hasPermission(user?.permissions, PERMISSIONS.EXPENSES_REJECT);
  const canPay = hasPermission(user?.permissions, PERMISSIONS.EXPENSES_PAY);
  const canReverse = hasPermission(user?.permissions, PERMISSIONS.EXPENSES_REVERSE_TREASURY);

  const [rows, setRows] = useState<Expense[]>([]);
  const [pagination, setPagination] = useState<PaginationState>({ page: 1, pages: 1, total: 0 });
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [loading, setLoading] = useState(true);

  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);

  const [rejectTarget, setRejectTarget] = useState<Expense | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  const [reverseTarget, setReverseTarget] = useState<Expense | null>(null);
  const [reverseReason, setReverseReason] = useState('');

  const load = useCallback(() => {
    setLoading(true);
    const params: Record<string, string | number> = { page, limit: 20 };
    if (statusFilter) params.status = statusFilter;
    if (categoryFilter) params.category = categoryFilter;
    if (dateFrom) params.dateFrom = dateFrom;
    if (dateTo) params.dateTo = dateTo;
    expenseApi.list(params)
      .then((res) => {
        setRows(res.data.expenses || []);
        setPagination({
          page: res.data.pagination?.page || page,
          pages: res.data.pagination?.pages || 1,
          total: res.data.pagination?.total || 0,
        });
      })
      .catch(() => toast.error('تعذر تحميل المصروفات'))
      .finally(() => setLoading(false));
  }, [page, statusFilter, categoryFilter, dateFrom, dateTo]);

  useEffect(() => { void load(); }, [load]);

  const submitCreate = async () => {
    if (!form.title.trim()) return toast.error('عنوان المصروف مطلوب');
    const amt = Number(form.amount);
    if (!Number.isFinite(amt) || amt <= 0) return toast.error('أدخل مبلغاً صحيحاً');
    try {
      await expenseApi.create({
        title: form.title,
        category: form.category,
        amount: amt,
        taxAmount: Number(form.taxAmount) || 0,
        paymentMethod: form.paymentMethod,
        priority: form.priority,
        notes: form.notes,
      });
      toast.success('تم إنشاء المصروف بنجاح');
      setFormOpen(false);
      setForm(emptyForm);
      void load();
    } catch (e: unknown) {
      const msg = (e as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(msg || 'خطأ في إنشاء المصروف');
    }
  };

  const handleSubmit = async (id: string) => {
    try {
      await expenseApi.submit(id);
      toast.success('تم تقديم المصروف للمراجعة');
      void load();
    } catch (e: unknown) {
      const msg = (e as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(msg || 'تعذر تقديم المصروف');
    }
  };

  const handleApprove = async (id: string) => {
    try {
      await expenseApi.approve(id);
      toast.success('تمت الموافقة على المصروف');
      void load();
    } catch (e: unknown) {
      const msg = (e as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(msg || 'تعذرت الموافقة');
    }
  };

  const handleReject = async () => {
    if (!rejectTarget) return;
    if (rejectReason.trim().length < 3) return toast.error('اكتب سبب الرفض');
    try {
      await expenseApi.reject(rejectTarget._id, rejectReason.trim());
      toast.success('تم رفض المصروف');
      setRejectTarget(null);
      setRejectReason('');
      void load();
    } catch (e: unknown) {
      const msg = (e as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(msg || 'تعذر رفض المصروف');
    }
  };

  const handlePay = async (id: string) => {
    try {
      await expenseApi.pay(id);
      toast.success('تم تسجيل الدفع بنجاح');
      void load();
    } catch (e: unknown) {
      const msg = (e as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(msg || 'تعذر تسجيل الدفع');
    }
  };

  const handleReverse = async () => {
    if (!reverseTarget) return;
    if (reverseReason.trim().length < 3) return toast.error('اكتب سبب العكس');
    try {
      await expenseApi.reverse(reverseTarget._id, reverseReason.trim());
      toast.success('تم عكس المصروف بنجاح');
      setReverseTarget(null);
      setReverseReason('');
      void load();
    } catch (e: unknown) {
      const msg = (e as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(msg || 'تعذر عكس المصروف');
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
            { value: 'rejected', label: 'مرفوض' },
            { value: 'reversed', label: 'معكوس' },
          ]}
          className="max-w-[180px]"
        />
        <Select
          placeholder="كل الفئات"
          value={categoryFilter}
          onChange={(e) => { setCategoryFilter(e.target.value); setPage(1); }}
          options={[
            { value: '', label: 'كل الفئات' },
            { value: 'rent', label: 'إيجار' },
            { value: 'utilities', label: 'مرافق' },
            { value: 'salaries', label: 'رواتب' },
            { value: 'supplies', label: 'مستلزمات' },
            { value: 'maintenance', label: 'صيانة' },
            { value: 'marketing', label: 'تسويق' },
            { value: 'travel', label: 'سفر' },
            { value: 'insurance', label: 'تأمين' },
            { value: 'other', label: 'أخرى' },
          ]}
          className="max-w-[180px]"
        />
        <Input type="date" value={dateFrom} onChange={(e) => { setDateFrom(e.target.value); setPage(1); }} className="max-w-[160px]" />
        <Input type="date" value={dateTo} onChange={(e) => { setDateTo(e.target.value); setPage(1); }} className="max-w-[160px]" />
        {canSubmit && (
          <Button onClick={() => { setForm(emptyForm); setFormOpen(true); }} className="mr-auto">
            <PlusCircle className="h-4 w-4 ml-1" /> مصروف جديد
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
                  <th className="p-3 text-right">العنوان</th>
                  <th className="p-3 text-right">الفئة</th>
                  <th className="p-3 text-right">المبلغ</th>
                  <th className="p-3 text-right">الحالة</th>
                  <th className="p-3 text-right">مقدم من</th>
                  <th className="p-3 text-right">التاريخ</th>
                  <th className="p-3 text-right">إجراءات</th>
                </tr>
              </thead>
              <tbody>
                {loading && (
                  <tr><td colSpan={8} className="p-6 text-center text-muted-foreground">...جاري التحميل</td></tr>
                )}
                {!loading && rows.length === 0 && (
                  <tr><td colSpan={8} className="p-6 text-center text-muted-foreground">لا توجد مصروفات</td></tr>
                )}
                {rows.map((e) => (
                  <tr key={e._id} className="border-b last:border-0 hover:bg-muted/30">
                    <td className="p-3 font-mono">{e.expenseNumber}</td>
                    <td className="p-3">{e.title}</td>
                    <td className="p-3">{categoryBadge(e.category)}</td>
                    <td className="p-3 font-semibold">{fmt(e.totalAmount)}</td>
                    <td className="p-3">{statusBadge(e.status)}</td>
                    <td className="p-3">{e.requestedBy?.name || '—'}</td>
                    <td className="p-3">{new Date(e.createdAt).toLocaleDateString(DATE_LOCALE)}</td>
                    <td className="p-3"><RowActions>
                        {e.status === 'draft' && canSubmit && (
                          <Button variant="ghost" size="sm" onClick={() => handleSubmit(e._id)} title="تقديم">
                            <Send className="h-3.5 w-3.5" />
                          </Button>
                        )}
                        {e.status === 'pending' && canApprove && (
                          <Button variant="ghost" size="sm" onClick={() => handleApprove(e._id)} title="موافقة">
                            <CheckCircle className="h-3.5 w-3.5 text-green-600" />
                          </Button>
                        )}
                        {e.status === 'pending' && canReject && (
                          <Button variant="ghost" size="sm" onClick={() => setRejectTarget(e)} title="رفض">
                            <Ban className="h-3.5 w-3.5 text-red-600" />
                          </Button>
                        )}
                        {e.status === 'approved' && canPay && (
                          <Button variant="ghost" size="sm" onClick={() => handlePay(e._id)} title="دفع">
                            <Banknote className="h-3.5 w-3.5 text-green-600" />
                          </Button>
                        )}
                        {e.status === 'paid' && canReverse && (
                          <Button variant="ghost" size="sm" onClick={() => setReverseTarget(e)} title="عكس">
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

      <Pagination {...pagination} onChange={setPage} label="مصروف" />

      <Modal isOpen={formOpen} onClose={() => setFormOpen(false)} title="مصروف جديد" size="lg">
        <div className="space-y-4">
          <Input placeholder="عنوان المصروف" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          <Select
            label="الفئة"
            value={form.category}
            onChange={(e) => setForm({ ...form, category: e.target.value })}
            options={[
              { value: 'rent', label: 'إيجار' },
              { value: 'utilities', label: 'مرافق' },
              { value: 'salaries', label: 'رواتب' },
              { value: 'supplies', label: 'مستلزمات' },
              { value: 'maintenance', label: 'صيانة' },
              { value: 'marketing', label: 'تسويق' },
              { value: 'travel', label: 'سفر' },
              { value: 'insurance', label: 'تأمين' },
              { value: 'other', label: 'أخرى' },
            ]}
          />
          <Input type="number" min="0" step="0.01" placeholder="المبلغ" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
          <Input type="number" min="0" step="0.01" placeholder="ضريبة (اختياري)" value={form.taxAmount} onChange={(e) => setForm({ ...form, taxAmount: e.target.value })} />
          <Select
            label="طريقة الدفع"
            value={form.paymentMethod}
            onChange={(e) => setForm({ ...form, paymentMethod: e.target.value })}
            options={[
              { value: 'cash', label: 'نقدي' },
              { value: 'card', label: 'بطاقة' },
              { value: 'bank_transfer', label: 'تحويل بنكي' },
              { value: 'check', label: 'شيك' },
              { value: 'other', label: 'أخرى' },
            ]}
          />
          <Select
            label="الأولوية"
            value={form.priority}
            onChange={(e) => setForm({ ...form, priority: e.target.value })}
            options={[
              { value: 'low', label: 'منخفضة' },
              { value: 'medium', label: 'متوسطة' },
              { value: 'high', label: 'عالية' },
              { value: 'urgent', label: 'عاجلة' },
            ]}
          />
          <Input placeholder="ملاحظات" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setFormOpen(false)}>إلغاء</Button>
            <Button onClick={submitCreate}>إنشاء المصروف</Button>
          </div>
        </div>
      </Modal>

      <Modal isOpen={!!rejectTarget} onClose={() => { setRejectTarget(null); setRejectReason(''); }} title="رفض المصروف">
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            سيتم رفض المصروف <span className="font-semibold">{rejectTarget?.expenseNumber}</span>.
          </p>
          <Input placeholder="سبب الرفض (مطلوب)" value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => { setRejectTarget(null); setRejectReason(''); }}>إلغاء</Button>
            <Button variant="destructive" onClick={handleReject}>تأكيد الرفض</Button>
          </div>
        </div>
      </Modal>

      <Modal isOpen={!!reverseTarget} onClose={() => { setReverseTarget(null); setReverseReason(''); }} title="عكس المصروف">
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            سيتم عكس المصروف <span className="font-semibold">{reverseTarget?.expenseNumber}</span> واستعادة المبلغ.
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
