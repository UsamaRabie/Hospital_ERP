'use client';
import RowActions from '@/components/shared/RowActions';
import { NUMBER_LOCALE } from '@/lib/format';

import { useCallback, useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Modal } from '@/components/ui/modal';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import Pagination, { PaginationState } from '@/components/shared/Pagination';
import { hrApi, hrPhase15Api } from '@/lib/api';
import { hasAnyPermission, hasPermission, PERMISSIONS } from '@/lib/permissions';
import { useAppSelector } from '@/hooks/redux';
import toast from 'react-hot-toast';
import { CheckCircle2, HandCoins, PlusCircle, XCircle, XOctagon } from 'lucide-react';

interface AdvanceRow {
  _id: string;
  advanceNumber: string;
  amount: number;
  installments: number;
  installmentAmount: number;
  reason?: string;
  status: string;
  rejectionReason?: string;
  cancellationReason?: string;
  employee?: { name?: string; employeeCode?: string };
}

const tabLabels: Record<string, string> = {
  '': 'الكل',
  pending: 'قيد الانتظار',
  approved: 'معتمدة',
  rejected: 'مرفوضة',
  cancelled: 'ملغاة',
};

const statusVariant: Record<string, 'default' | 'secondary' | 'destructive' | 'outline'> = {
  pending: 'secondary',
  approved: 'default',
  rejected: 'destructive',
  cancelled: 'outline',
};

const statusText: Record<string, string> = {
  pending: 'قيد الانتظار',
  approved: 'معتمدة',
  rejected: 'مرفوضة',
  cancelled: 'ملغاة',
  draft: 'مسودة',
};

export default function AdvancesManager() {
  const user = useAppSelector((s) => s.auth.user);
  const canRequest = hasAnyPermission(user?.permissions, [PERMISSIONS.HR_ADVANCES_REQUEST, PERMISSIONS.HR_ADVANCES_APPROVE]);
  const canApprove = hasPermission(user?.permissions, PERMISSIONS.HR_ADVANCES_APPROVE);
  const canView = hasAnyPermission(user?.permissions, [PERMISSIONS.HR_ADVANCES_VIEW, PERMISSIONS.HR_ADVANCES_APPROVE]);

  const [rows, setRows] = useState<AdvanceRow[]>([]);
  const [pageState, setPageState] = useState<PaginationState>({ page: 1, pages: 1, total: 0 });
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);

  const [employees, setEmployees] = useState<Array<{ _id: string; name: string; employeeCode?: string }>>([]);
  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState({ employeeId: '', amount: '', installments: '1', reason: '' });

  const [reasonFor, setReasonFor] = useState<{ id: string; action: 'reject' | 'cancel' } | null>(null);
  const [reasonText, setReasonText] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await hrPhase15Api.advances({ status: statusFilter || undefined, page: pageState.page, limit: 10 });
      const d = res.data as { items?: AdvanceRow[]; pagination?: PaginationState };
      setRows(d.items || []);
      if (d.pagination) setPageState(d.pagination);
    } catch {
      toast.error('تعذر تحميل السلف');
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusFilter, pageState.page]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    hrApi.employees({ limit: 200 })
      .then((r) => setEmployees(((r.data as { employees?: Array<{ _id: string; name: string; employeeCode?: string }> }).employees) || []))
      .catch(() => undefined);
  }, []);

  const submitCreate = async () => {
    const amount = Number(form.amount);
    if (!Number.isFinite(amount) || amount <= 0) return toast.error('أدخل مبلغ السلفة');
    if (form.reason.trim().length < 5) return toast.error('السبب مطلوب (٥ أحرف على الأقل)');
    try {
      await hrPhase15Api.createAdvance({
        amount,
        installments: Number(form.installments),
        reason: form.reason.trim(),
        employeeId: form.employeeId || undefined,
      });
      toast.success('تم إنشاء طلب السلفة');
      setCreateOpen(false);
      setForm({ employeeId: '', amount: '', installments: '1', reason: '' });
      void load();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(msg || 'فشل إنشاء السلفة');
    }
  };

  const approve = async (id: string) => {
    try {
      await hrPhase15Api.approveAdvance(id);
      toast.success('تمت الموافقة على السلفة');
      void load();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(msg || 'تعذرت الموافقة');
    }
  };

  const submitReason = async () => {
    if (!reasonFor) return;
    if (reasonText.trim().length < 3) return toast.error('السبب مطلوب (٣ أحرف على الأقل)');
    try {
      if (reasonFor.action === 'reject') await hrPhase15Api.rejectAdvance(reasonFor.id, reasonText.trim());
      else await hrPhase15Api.cancelAdvance(reasonFor.id, reasonText.trim());
      toast.success(reasonFor.action === 'reject' ? 'تم رفض السلفة' : 'تم إلغاء السلفة');
      setReasonFor(null);
      setReasonText('');
      void load();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(msg || 'تعذر تنفيذ العملية');
    }
  };

  if (!canView) {
    return <p className="text-sm text-muted-foreground py-6 text-center">ليست لديك صلاحية للاطلاع على السلف</p>;
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <CardTitle className="flex items-center gap-2 text-lg"><HandCoins className="h-5 w-5 text-primary" /> السلف والاقتراض</CardTitle>
          {canRequest && (
            <Button size="sm" onClick={() => setCreateOpen(true)}><PlusCircle className="h-4 w-4 ml-1" /> طلب سلفة</Button>
          )}
        </CardHeader>
        <CardContent>
          <div className="flex gap-2 mb-4 flex-wrap">
            {Object.entries(tabLabels).map(([value, label]) => (
              <Button key={value} variant={statusFilter === value ? 'default' : 'outline'} size="sm"
                onClick={() => { setStatusFilter(value); setPageState((p) => ({ ...p, page: 1 })); }}>
                {label}
              </Button>
            ))}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-right text-muted-foreground border-b">
                  <th className="py-2 px-3">الرقم</th>
                  <th className="py-2 px-3">الموظف</th>
                  <th className="py-2 px-3">المبلغ</th>
                  <th className="py-2 px-3">الأقساط</th>
                  <th className="py-2 px-3">قسط الدورة</th>
                  <th className="py-2 px-3">السبب</th>
                  <th className="py-2 px-3">الحالة</th>
                  <th className="py-2 px-3">إجراءات</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={8} className="py-8 text-center text-muted-foreground">جارٍ التحميل...</td></tr>
                ) : rows.length === 0 ? (
                  <tr><td colSpan={8} className="py-8 text-center text-muted-foreground">لا توجد سلف</td></tr>
                ) : (
                  rows.map((row) => (
                    <tr key={row._id} className="border-b last:border-0 hover:bg-muted/40">
                      <td className="py-2 px-3 font-mono text-xs">{row.advanceNumber}</td>
                      <td className="py-2 px-3">{row.employee?.name}<span className="block text-xs text-muted-foreground font-mono">{row.employee?.employeeCode}</span></td>
                      <td className="py-2 px-3 font-medium">{row.amount.toLocaleString(NUMBER_LOCALE)}</td>
                      <td className="py-2 px-3">{row.installments}</td>
                      <td className="py-2 px-3">{row.installmentAmount.toLocaleString(NUMBER_LOCALE)}</td>
                      <td className="py-2 px-3 text-xs max-w-[16rem] truncate" title={row.reason}>{row.reason || '-'}</td>
                      <td className="py-2 px-3">
                        <Badge variant={statusVariant[row.status] || 'outline'}>{statusText[row.status] || row.status}</Badge>
                        {row.status === 'rejected' && row.rejectionReason ? <span className="block text-xs text-muted-foreground mt-0.5" title={row.rejectionReason}>سبب الرفض: {row.rejectionReason}</span> : null}
                        {row.status === 'cancelled' && row.cancellationReason ? <span className="block text-xs text-muted-foreground mt-0.5" title={row.cancellationReason}>سبب الإلغاء: {row.cancellationReason}</span> : null}
                      </td>
                      <td className="py-2 px-3"><RowActions>
                          {canApprove && row.status === 'pending' && (
                            <>
                              <Button size="sm" variant="success" onClick={() => void approve(row._id)}>
                                <CheckCircle2 className="h-3.5 w-3.5 ml-1" /> موافقة
                              </Button>
                              <Button size="sm" variant="destructive" onClick={() => { setReasonFor({ id: row._id, action: 'reject' }); setReasonText(''); }}>
                                <XCircle className="h-3.5 w-3.5 ml-1" /> رفض
                              </Button>
                            </>
                          )}
                          {(canRequest || canApprove) && (row.status === 'pending' || row.status === 'draft') && (
                            <Button size="sm" variant="outline" onClick={() => { setReasonFor({ id: row._id, action: 'cancel' }); setReasonText(''); }}>
                              <XOctagon className="h-3.5 w-3.5 ml-1" /> إلغاء
                            </Button>
                          )}
                        </RowActions>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <Pagination {...pageState} onChange={(page) => setPageState((p) => ({ ...p, page }))} label="سلفة" />
        </CardContent>
      </Card>

      <Modal isOpen={createOpen} onClose={() => setCreateOpen(false)} title="طلب سلفة جديدة">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Select
            label="الموظف"
            value={form.employeeId}
            onChange={(e) => setForm({ ...form, employeeId: e.target.value })}
            options={[{ value: '', label: '— اختر (نفسك) —' }, ...employees.map((emp) => ({ value: emp._id, label: `${emp.name}${emp.employeeCode ? ` (${emp.employeeCode})` : ''}` }))]}
          />
          <Input label="المبلغ *" type="number" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
          <Input label="عدد الأقساط *" type="number" min={1} max={24} value={form.installments} onChange={(e) => setForm({ ...form, installments: e.target.value })} />
          <Input label="السبب *" className="sm:col-span-2" value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} placeholder="اذكر سبب السلفة..." />
        </div>
        {Number(form.amount) > 0 && Number(form.installments) > 0 && (
          <p className="text-sm text-muted-foreground mt-3">قسط الدورة التقريبي: {(Number(form.amount) / Number(form.installments)).toLocaleString(NUMBER_LOCALE)}</p>
        )}
        <div className="flex justify-end gap-2 mt-4">
          <Button variant="outline" onClick={() => setCreateOpen(false)}>إلغاء</Button>
          <Button onClick={() => void submitCreate()}>إرسال الطلب</Button>
        </div>
      </Modal>

      <Modal isOpen={!!reasonFor} onClose={() => setReasonFor(null)}
        title={reasonFor?.action === 'reject' ? 'رفض السلفة' : 'إلغاء السلفة'} size="sm">
        <Input label={reasonFor?.action === 'reject' ? 'سبب الرفض *' : 'سبب الإلغاء *'} value={reasonText} onChange={(e) => setReasonText(e.target.value)} placeholder="اكتب السبب..." />
        <div className="flex justify-end gap-2 mt-4">
          <Button variant="outline" onClick={() => setReasonFor(null)}>إلغاء</Button>
          <Button variant={reasonFor?.action === 'reject' ? 'destructive' : 'outline'} onClick={() => void submitReason()}>تأكيد</Button>
        </div>
      </Modal>
    </div>
  );
}
