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
import { ArrowRightLeft, PlusCircle, CheckCircle, Ban, Send } from 'lucide-react';

interface Transfer {
  _id: string;
  transferNumber: string;
  fromAccount?: { accountNumber: string; accountName: string };
  toAccount?: { accountNumber: string; accountName: string };
  amount: number;
  purpose?: string;
  notes?: string;
  status: string;
  createdAt: string;
}

interface AccountOption {
  _id: string;
  accountNumber: string;
  accountName: string;
}

const statusBadge = (s: string) => {
  const map: Record<string, { label: string; className: string }> = {
    pending: { label: 'قيد الانتظار', className: 'bg-amber-100 text-amber-700' },
    approved: { label: 'موافق عليه', className: 'bg-blue-100 text-blue-700' },
    completed: { label: 'مكتمل', className: 'bg-green-100 text-green-700' },
    cancelled: { label: 'ملغي', className: 'bg-gray-100 text-gray-700' },
    rejected: { label: 'مرفوض', className: 'bg-red-100 text-red-700' },
  };
  const info = map[s] || { label: s, className: 'bg-gray-100 text-gray-700' };
  return <Badge className={info.className}>{info.label}</Badge>;
};

const fmt = (n: number) => Number(n ?? 0).toLocaleString(NUMBER_LOCALE, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const emptyForm = { fromAccount: '', toAccount: '', amount: '', purpose: '', notes: '' };

export default function TransferManager() {
  const user = useAppSelector((s) => s.auth.user);
  const canCreate = hasPermission(user?.permissions, PERMISSIONS.TREASURY_CREATE_TRANSFER);
  const canApprove = hasPermission(user?.permissions, PERMISSIONS.TREASURY_APPROVE_TRANSFER);
  const canComplete = hasPermission(user?.permissions, PERMISSIONS.TREASURY_COMPLETE_TRANSFER);

  const [rows, setRows] = useState<Transfer[]>([]);
  const [pagination, setPagination] = useState<PaginationState>({ page: 1, pages: 1, total: 0 });
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);

  const [accounts, setAccounts] = useState<AccountOption[]>([]);
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);

  const [cancelTarget, setCancelTarget] = useState<Transfer | null>(null);
  const [cancelReason, setCancelReason] = useState('');

  const load = useCallback(() => {
    setLoading(true);
    const params: Record<string, string | number> = { page, limit: 20 };
    if (statusFilter) params.status = statusFilter;
    treasuryApi.listTransfers(params)
      .then((res) => {
        setRows(res.data.transfers || []);
        setPagination({
          page: res.data.pagination?.page || page,
          pages: res.data.pagination?.pages || 1,
          total: res.data.pagination?.total || 0,
        });
      })
      .catch(() => toast.error('تعذر تحميل التحويلات'))
      .finally(() => setLoading(false));
  }, [page, statusFilter]);

  useEffect(() => { void load(); }, [load]);

  const loadAccounts = useCallback(async () => {
    try {
      const res = await treasuryApi.listTreasuryAccounts({ status: 'active', limit: 100 });
      setAccounts(res.data.accounts || []);
    } catch { /* empty */ }
  }, []);

  useEffect(() => { if (formOpen) void loadAccounts(); }, [formOpen, loadAccounts]);

  const submitCreate = async () => {
    if (!form.fromAccount) return toast.error('اختر الحساب المصدر');
    if (!form.toAccount) return toast.error('اختر الحساب الوجهة');
    if (form.fromAccount === form.toAccount) return toast.error('يجب أن يكون الحسابان مختلفين');
    const amt = Number(form.amount);
    if (!Number.isFinite(amt) || amt <= 0) return toast.error('أدخل مبلغاً صحيحاً');
    try {
      await treasuryApi.createTransfer({
        fromAccountId: form.fromAccount,
        toAccountId: form.toAccount,
        amount: amt,
        purpose: form.purpose,
        notes: form.notes,
      });
      toast.success('تم إنشاء التحويل بنجاح');
      setFormOpen(false);
      setForm(emptyForm);
      void load();
    } catch (e: unknown) {
      const msg = (e as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(msg || 'خطأ في إنشاء التحويل');
    }
  };

  const handleApprove = async (id: string) => {
    try {
      await treasuryApi.approveTransfer(id);
      toast.success('تمت الموافقة على التحويل');
      void load();
    } catch (e: unknown) {
      const msg = (e as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(msg || 'تعذرت الموافقة');
    }
  };

  const handleComplete = async (id: string) => {
    try {
      await treasuryApi.completeTransfer(id);
      toast.success('تم إكمال التحويل بنجاح');
      void load();
    } catch (e: unknown) {
      const msg = (e as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(msg || 'تعذر إكمال التحويل');
    }
  };

  const handleCancel = async () => {
    if (!cancelTarget) return;
    if (cancelReason.trim().length < 3) return toast.error('اكتب سبب الإلغاء');
    try {
      await treasuryApi.cancelTransfer(cancelTarget._id, cancelReason.trim());
      toast.success('تم إلغاء التحويل');
      setCancelTarget(null);
      setCancelReason('');
      void load();
    } catch (e: unknown) {
      const msg = (e as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(msg || 'تعذر الإلغاء');
    }
  };

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle className="text-base flex items-center gap-2">
          <ArrowRightLeft className="h-5 w-5 text-primary" /> التحويلات بين الحسابات
        </CardTitle>
        {canCreate && (
          <Button size="sm" onClick={() => { setForm(emptyForm); setFormOpen(true); }}>
            <PlusCircle className="h-4 w-4 mr-1" /> تحويل جديد
          </Button>
        )}
      </CardHeader>
      <CardContent>
        <div className="flex flex-wrap gap-3 mb-4">
          <Select
            placeholder="كل الحالات"
            value={statusFilter}
            onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
            options={[
              { value: '', label: 'كل الحالات' },
              { value: 'pending', label: 'قيد الانتظار' },
              { value: 'approved', label: 'موافق عليه' },
              { value: 'completed', label: 'مكتمل' },
              { value: 'cancelled', label: 'ملغي' },
              { value: 'rejected', label: 'مرفوض' },
            ]}
            className="max-w-[180px]"
          />
        </div>

        {loading ? (
          <div className="py-12 text-center text-muted-foreground">جارٍ التحميل...</div>
        ) : rows.length === 0 ? (
          <div className="py-12 text-center text-muted-foreground">لا توجد تحويلات مسجلة</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-muted-foreground">
                  <th className="text-right py-2 px-3 font-medium">رقم التحويل</th>
                  <th className="text-right py-2 px-3 font-medium">من حساب</th>
                  <th className="text-right py-2 px-3 font-medium">إلى حساب</th>
                  <th className="text-right py-2 px-3 font-medium">المبلغ</th>
                  <th className="text-right py-2 px-3 font-medium">التاريخ</th>
                  <th className="text-right py-2 px-3 font-medium">الحالة</th>
                  <th className="text-right py-2 px-3 font-medium">إجراءات</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((t) => (
                  <tr key={t._id} className="border-b hover:bg-muted/30">
                    <td className="py-2 px-3 font-mono">{t.transferNumber}</td>
                    <td className="py-2 px-3">{t.fromAccount?.accountName || '—'}</td>
                    <td className="py-2 px-3">{t.toAccount?.accountName || '—'}</td>
                    <td className="py-2 px-3 font-semibold">{fmt(t.amount)}</td>
                    <td className="py-2 px-3">{new Date(t.createdAt).toLocaleDateString(DATE_LOCALE)}</td>
                    <td className="py-2 px-3">{statusBadge(t.status)}</td>
                    <td className="py-2 px-3"><RowActions>
                        {t.status === 'pending' && canApprove && (
                          <Button variant="ghost" size="sm" onClick={() => handleApprove(t._id)} title="موافقة">
                            <CheckCircle className="h-3.5 w-3.5 text-green-600" />
                          </Button>
                        )}
                        {t.status === 'approved' && canComplete && (
                          <Button variant="ghost" size="sm" onClick={() => handleComplete(t._id)} title="إكمال">
                            <Send className="h-3.5 w-3.5 text-blue-600" />
                          </Button>
                        )}
                        {['pending', 'approved'].includes(t.status) && (
                          <Button variant="ghost" size="sm" onClick={() => setCancelTarget(t)} title="إلغاء">
                            <Ban className="h-3.5 w-3.5 text-red-600" />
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

        <Pagination {...pagination} onChange={setPage} label="تحويل" />
      </CardContent>

      <Modal isOpen={formOpen} onClose={() => setFormOpen(false)} title="تحويل جديد" size="lg">
        <div className="space-y-4">
          <Select
            label="الحساب المصدر"
            placeholder="اختر حساباً مصدراً..."
            value={form.fromAccount}
            onChange={(e) => setForm({ ...form, fromAccount: e.target.value })}
            options={accounts.map((a) => ({ value: a._id, label: `${a.accountNumber} — ${a.accountName}` }))}
          />
          <Select
            label="الحساب الوجهة"
            placeholder="اختر حساباً وجهة..."
            value={form.toAccount}
            onChange={(e) => setForm({ ...form, toAccount: e.target.value })}
            options={accounts.map((a) => ({ value: a._id, label: `${a.accountNumber} — ${a.accountName}` }))}
          />
          <Input type="number" min="0.01" step="0.01" placeholder="المبلغ" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
          <Input placeholder="الغرض من التحويل" value={form.purpose} onChange={(e) => setForm({ ...form, purpose: e.target.value })} />
          <Input placeholder="ملاحظات" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setFormOpen(false)}>إلغاء</Button>
            <Button onClick={submitCreate}>إنشاء التحويل</Button>
          </div>
        </div>
      </Modal>

      <Modal isOpen={!!cancelTarget} onClose={() => { setCancelTarget(null); setCancelReason(''); }} title="إلغاء التحويل">
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            سيتم إلغاء التحويل <span className="font-semibold">{cancelTarget?.transferNumber}</span>.
          </p>
          <Input placeholder="سبب الإلغاء (مطلوب)" value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => { setCancelTarget(null); setCancelReason(''); }}>رجوع</Button>
            <Button variant="destructive" onClick={handleCancel}>تأكيد الإلغاء</Button>
          </div>
        </div>
      </Modal>
    </Card>
  );
}
