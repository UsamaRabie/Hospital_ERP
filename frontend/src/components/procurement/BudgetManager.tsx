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
import { procurementApi } from '@/lib/api';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';
import { useAppSelector } from '@/hooks/redux';
import toast from 'react-hot-toast';
import { Wallet, PlusCircle, CheckCircle, Lock, RefreshCw } from 'lucide-react';

interface BudgetRow {
  _id: string;
  budgetNumber: string;
  name: string;
  fiscalYear: number;
  allocatedAmount: number;
  committedAmount: number;
  spentAmount: number;
  remainingAmount: number;
  status: string;
  startDate: string;
  endDate: string;
  notes?: string;
}

const statusLabels: Record<string, string> = {
  draft: 'مسودة',
  active: 'نشطة',
  closed: 'مغلقة',
  cancelled: 'ملغاة',
};

const statusVariant: Record<string, string> = {
  draft: 'secondary',
  active: 'success',
  closed: 'default',
  cancelled: 'destructive',
};

const currentYear = new Date().getFullYear();
const yearOptions = Array.from({ length: 5 }, (_, i) => currentYear + i - 1);

export default function BudgetManager() {
  const user = useAppSelector((s) => s.auth.user);
  const canManage = hasPermission(user?.permissions, PERMISSIONS.PROCUREMENT_MANAGE_BUDGET);
  const canApprove = hasPermission(user?.permissions, PERMISSIONS.PROCUREMENT_APPROVE_BUDGET);

  const [rows, setRows] = useState<BudgetRow[]>([]);
  const [pageState, setPageState] = useState<PaginationState>({ page: 1, pages: 1, total: 0 });
  const [yearFilter, setYearFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<BudgetRow | null>(null);
  const [form, setForm] = useState({ name: '', fiscalYear: String(currentYear), allocatedAmount: '', startDate: '', endDate: '', notes: '' });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await procurementApi.listBudgets({
        fiscalYear: yearFilter ? Number(yearFilter) : undefined,
        status: statusFilter || undefined,
        page: pageState.page,
        limit: 10,
      });
      const d = res.data as { data?: BudgetRow[]; pagination?: PaginationState };
      setRows(d.data || []);
      if (d.pagination) setPageState(d.pagination);
    } catch {
      toast.error('تعذر تحميل الميزانيات');
    } finally {
      setLoading(false);
    }
  }, [yearFilter, statusFilter, pageState.page]);

  useEffect(() => { void load(); }, [load]);

  const openCreate = () => { setEditing(null); setForm({ name: '', fiscalYear: String(currentYear), allocatedAmount: '', startDate: '', endDate: '', notes: '' }); setFormOpen(true); };

  const openEdit = (b: BudgetRow) => {
    setEditing(b);
    setForm({ name: b.name, fiscalYear: String(b.fiscalYear), allocatedAmount: String(b.allocatedAmount), startDate: b.startDate ? b.startDate.slice(0, 10) : '', endDate: b.endDate ? b.endDate.slice(0, 10) : '', notes: b.notes || '' });
    setFormOpen(true);
  };

  const submitForm = async () => {
    if (!form.name.trim()) return toast.error('اسم الميزانية مطلوب');
    if (!form.allocatedAmount || Number(form.allocatedAmount) < 0) return toast.error('المبلغ المخصص مطلوب');
    if (!form.startDate || !form.endDate) return toast.error('تواريخ الميزانية مطلوبة');
    try {
      if (editing) {
        await procurementApi.updateBudget(editing._id, { name: form.name.trim(), allocatedAmount: Number(form.allocatedAmount), notes: form.notes || undefined });
        toast.success('تم تحديث الميزانية');
      } else {
        await procurementApi.createBudget({
          name: form.name.trim(),
          fiscalYear: Number(form.fiscalYear),
          allocatedAmount: Number(form.allocatedAmount),
          startDate: form.startDate,
          endDate: form.endDate,
          notes: form.notes || undefined,
        });
        toast.success('تم إنشاء الميزانية');
      }
      setFormOpen(false);
      setEditing(null);
      void load();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(msg || 'فشل حفظ الميزانية');
    }
  };

  const activate = async (b: BudgetRow) => {
    try {
      await procurementApi.activateBudget(b._id);
      toast.success('تم تفعيل الميزانية');
      void load();
    } catch {
      toast.error('تعذر تفعيل الميزانية');
    }
  };

  const close = async (b: BudgetRow) => {
    try {
      await procurementApi.closeBudget(b._id);
      toast.success('تم إغلاق الميزانية');
      void load();
    } catch {
      toast.error('تعذر إغلاق الميزانية');
    }
  };

  const budgetUtilization = (b: BudgetRow) => {
    if (!b.allocatedAmount) return 0;
    return Math.round(((b.committedAmount + b.spentAmount) / b.allocatedAmount) * 100);
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <CardTitle className="flex items-center gap-2 text-lg"><Wallet className="h-5 w-5 text-primary" /> ميزانيات المشتريات</CardTitle>
          {canManage && (
            <Button onClick={openCreate} size="sm"><PlusCircle className="h-4 w-4 ml-1" /> ميزانية جديدة</Button>
          )}
        </CardHeader>
        <CardContent>
          <div className="flex flex-col sm:flex-row gap-3 mb-4">
            <Select className="sm:w-44" value={yearFilter} onChange={(e) => { setYearFilter(e.target.value); setPageState((p) => ({ ...p, page: 1 })); }} options={[{ value: '', label: 'كل السنوات' }, ...yearOptions.map((y) => ({ value: String(y), label: String(y) }))]} />
            <Select className="sm:w-44" value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPageState((p) => ({ ...p, page: 1 })); }} options={[{ value: '', label: 'كل الحالات' }, { value: 'draft', label: 'مسودة' }, { value: 'active', label: 'نشطة' }, { value: 'closed', label: 'مغلقة' }, { value: 'cancelled', label: 'ملغاة' }]} />
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-right text-muted-foreground border-b">
                  <th className="py-2 px-3">الرقم</th>
                  <th className="py-2 px-3">الاسم</th>
                  <th className="py-2 px-3">السنة المالية</th>
                  <th className="py-2 px-3">المخصص</th>
                  <th className="py-2 px-3">الاستخدام</th>
                  <th className="py-2 px-3">الفترة</th>
                  <th className="py-2 px-3">الحالة</th>
                  <th className="py-2 px-3">إجراءات</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={8} className="py-8 text-center text-muted-foreground">جارٍ التحميل...</td></tr>
                ) : rows.length === 0 ? (
                  <tr><td colSpan={8} className="py-8 text-center text-muted-foreground">لا توجد ميزانيات</td></tr>
                ) : rows.map((row) => {
                  const utilization = budgetUtilization(row);
                  return (
                    <tr key={row._id} className="border-b last:border-0 hover:bg-muted/40">
                      <td className="py-2 px-3 font-mono text-xs">{row.budgetNumber}</td>
                      <td className="py-2 px-3">{row.name}</td>
                      <td className="py-2 px-3">{row.fiscalYear}</td>
                      <td className="py-2 px-3">{row.allocatedAmount?.toLocaleString(NUMBER_LOCALE)}</td>
                      <td className="py-2 px-3">
                        <div className="flex items-center gap-2">
                          <div className="w-24 h-2 bg-muted rounded-full overflow-hidden">
                            <div className={`h-full ${utilization > 100 ? 'bg-destructive' : 'bg-primary'}`} style={{ width: `${Math.min(utilization, 100)}%` }} />
                          </div>
                          <span className="text-xs">{utilization}%</span>
                        </div>
                      </td>
                      <td className="py-2 px-3 text-xs">{new Date(row.startDate).toLocaleDateString(DATE_LOCALE)}<span className="block">{new Date(row.endDate).toLocaleDateString(DATE_LOCALE)}</span></td>
                      <td className="py-2 px-3"><Badge variant={statusVariant[row.status] as 'default' | 'destructive' | 'secondary' | 'success'}>{statusLabels[row.status] || row.status}</Badge></td>
                      <td className="py-2 px-3"><RowActions>
                          {row.status === 'draft' && canManage && (
                            <Button variant="outline" size="sm" onClick={() => openEdit(row)}><RefreshCw className="h-3.5 w-3.5 ml-1" /> تعديل</Button>
                          )}
                          {row.status === 'draft' && canApprove && (
                            <Button variant="default" size="sm" onClick={() => void activate(row)}><CheckCircle className="h-3.5 w-3.5 ml-1" /> تفعيل</Button>
                          )}
                          {row.status === 'active' && canApprove && (
                            <Button variant="outline" size="sm" onClick={() => void close(row)}><Lock className="h-3.5 w-3.5 ml-1" /> إغلاق</Button>
                          )}
                        </RowActions>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Pagination {...pageState} onChange={(page) => setPageState((p) => ({ ...p, page }))} />
        </CardContent>
      </Card>

      {/* Create / Edit */}
      <Modal isOpen={formOpen} onClose={() => setFormOpen(false)} title={editing ? 'تعديل الميزانية' : 'ميزانية جديدة'}>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Input label="اسم الميزانية *" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <Select label="السنة المالية" value={form.fiscalYear} onChange={(e) => setForm({ ...form, fiscalYear: e.target.value })} options={yearOptions.map((y) => ({ value: String(y), label: String(y) }))} />
          <Input label="المبلغ المخصص *" type="number" value={form.allocatedAmount} onChange={(e) => setForm({ ...form, allocatedAmount: e.target.value })} />
          <Input label="تاريخ البداية *" type="date" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} />
          <Input label="تاريخ النهاية *" type="date" value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} />
          <div className="sm:col-span-2">
            <Input label="ملاحظات" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
          </div>
        </div>
        <div className="flex justify-end gap-2 mt-4">
          <Button variant="outline" onClick={() => setFormOpen(false)}>إلغاء</Button>
          <Button onClick={() => void submitForm()}>{editing ? 'حفظ' : 'إنشاء'}</Button>
        </div>
      </Modal>
    </div>
  );
}
