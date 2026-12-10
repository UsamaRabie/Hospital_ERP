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
import { treasuryApi } from '@/lib/api';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';
import { useAppSelector } from '@/hooks/redux';
import toast from 'react-hot-toast';
import { Landmark, PlusCircle, Pencil } from 'lucide-react';

interface TreasuryAccount {
  _id: string;
  accountNumber: string;
  accountName: string;
  nameAr?: string;
  type: string;
  bankName?: string;
  glAccountId?: string;
  currency: string;
  balance: number;
  isDefault: boolean;
  status: string;
}

const typeBadge = (t: string) => {
  const map: Record<string, { label: string; className: string }> = {
    bank: { label: 'بنك', className: 'bg-blue-100 text-blue-700' },
    cash_vault: { label: 'خزنة نقدية', className: 'bg-green-100 text-green-700' },
    investment: { label: 'استثمار', className: 'bg-purple-100 text-purple-700' },
    other: { label: 'أخرى', className: 'bg-gray-100 text-gray-700' },
  };
  const info = map[t] || { label: t, className: 'bg-gray-100 text-gray-700' };
  return <Badge className={info.className}>{info.label}</Badge>;
};

const statusBadge = (s: string) => {
  const map: Record<string, { label: string; variant: 'default' | 'secondary' | 'destructive' | 'outline' }> = {
    active: { label: 'نشط', variant: 'default' },
    inactive: { label: 'غير نشط', variant: 'secondary' },
  };
  const info = map[s] || { label: s, variant: 'secondary' as const };
  return <Badge variant={info.variant}>{info.label}</Badge>;
};

const emptyForm = {
  accountNumber: '',
  accountName: '',
  nameAr: '',
  type: 'bank',
  bankName: '',
  glAccountId: '',
  currency: 'SAR',
  isDefault: false,
};

const fmt = (n: number) => Number(n ?? 0).toLocaleString(NUMBER_LOCALE, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function TreasuryAccountManager() {
  const user = useAppSelector((s) => s.auth.user);
  const canManage = hasPermission(user?.permissions, PERMISSIONS.TREASURY_MANAGE_ACCOUNTS);
  const canView = hasPermission(user?.permissions, PERMISSIONS.TREASURY_VIEW);

  const [rows, setRows] = useState<TreasuryAccount[]>([]);
  const [pagination, setPagination] = useState<PaginationState>({ page: 1, pages: 1, total: 0 });
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [editTarget, setEditTarget] = useState<TreasuryAccount | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    treasuryApi.listTreasuryAccounts({ page, limit: 20 })
      .then((res) => {
        setRows(res.data.accounts || []);
        setPagination({
          page: res.data.pagination?.page || page,
          pages: res.data.pagination?.pages || 1,
          total: res.data.pagination?.total || 0,
        });
      })
      .catch(() => toast.error('تعذر تحميل الحسابات'))
      .finally(() => setLoading(false));
  }, [page]);

  useEffect(() => { void load(); }, [load]);

  const submitCreate = async () => {
    if (!form.accountNumber.trim()) return toast.error('رقم الحساب مطلوب');
    if (!form.accountName.trim()) return toast.error('اسم الحساب مطلوب');
    try {
      await treasuryApi.createTreasuryAccount(form as unknown as Record<string, unknown>);
      toast.success('تم إنشاء الحساب بنجاح');
      setFormOpen(false);
      setForm(emptyForm);
      void load();
    } catch (e: unknown) {
      const msg = (e as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(msg || 'خطأ في إنشاء الحساب');
    }
  };

  const submitEdit = async () => {
    if (!editTarget) return;
    if (!form.accountName.trim()) return toast.error('اسم الحساب مطلوب');
    try {
      await treasuryApi.updateTreasuryAccount(editTarget._id, form as unknown as Record<string, unknown>);
      toast.success('تم تحديث الحساب بنجاح');
      setEditTarget(null);
      setForm(emptyForm);
      void load();
    } catch (e: unknown) {
      const msg = (e as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(msg || 'خطأ في تحديث الحساب');
    }
  };

  const openEdit = (a: TreasuryAccount) => {
    setForm({
      accountNumber: a.accountNumber,
      accountName: a.accountName,
      nameAr: a.nameAr || '',
      type: a.type,
      bankName: a.bankName || '',
      glAccountId: a.glAccountId || '',
      currency: a.currency,
      isDefault: a.isDefault,
    });
    setEditTarget(a);
  };

  if (!canView) return null;

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle className="text-base flex items-center gap-2">
          <Landmark className="h-5 w-5 text-primary" /> حسابات الخزينة
        </CardTitle>
        {canManage && (
          <Button size="sm" onClick={() => { setForm(emptyForm); setFormOpen(true); }}>
            <PlusCircle className="h-4 w-4 mr-1" /> حساب جديد
          </Button>
        )}
      </CardHeader>
      <CardContent>
        {loading ? (
          <div className="py-12 text-center text-muted-foreground">جارٍ التحميل...</div>
        ) : rows.length === 0 ? (
          <div className="py-12 text-center text-muted-foreground">لا توجد حسابات خزينة مسجلة</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-muted-foreground">
                  <th className="text-right py-2 px-3 font-medium">رقم الحساب</th>
                  <th className="text-right py-2 px-3 font-medium">اسم الحساب</th>
                  <th className="text-right py-2 px-3 font-medium">النوع</th>
                  <th className="text-right py-2 px-3 font-medium">الرصيد</th>
                  <th className="text-right py-2 px-3 font-medium">العملة</th>
                  <th className="text-right py-2 px-3 font-medium">الحالة</th>
                  <th className="text-right py-2 px-3 font-medium">إجراءات</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((a) => (
                  <tr key={a._id} className="border-b hover:bg-muted/30">
                    <td className="py-2 px-3 font-mono">{a.accountNumber}</td>
                    <td className="py-2 px-3">
                      {a.accountName}
                      {a.isDefault && <Badge variant="outline" className="mr-2 text-xs">افتراضي</Badge>}
                    </td>
                    <td className="py-2 px-3">{typeBadge(a.type)}</td>
                    <td className="py-2 px-3 font-semibold">{fmt(a.balance)}</td>
                    <td className="py-2 px-3">{a.currency}</td>
                    <td className="py-2 px-3">{statusBadge(a.status)}</td>
                    <td className="py-2 px-3"><RowActions>
                      {canManage && (
                        <Button variant="ghost" size="sm" onClick={() => openEdit(a)}>
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </RowActions></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <Pagination {...pagination} onChange={setPage} label="حساب" />
      </CardContent>

      <Modal isOpen={formOpen} onClose={() => setFormOpen(false)} title="حساب خزينة جديد" size="lg">
        <div className="space-y-4">
          <Input placeholder="رقم الحساب" value={form.accountNumber} onChange={(e) => setForm({ ...form, accountNumber: e.target.value })} />
          <Input placeholder="اسم الحساب" value={form.accountName} onChange={(e) => setForm({ ...form, accountName: e.target.value })} />
          <Input placeholder="الاسم بالعربي" value={form.nameAr} onChange={(e) => setForm({ ...form, nameAr: e.target.value })} />
          <Select
            label="نوع الحساب"
            value={form.type}
            onChange={(e) => setForm({ ...form, type: e.target.value })}
            options={[
              { value: 'bank', label: 'بنك' },
              { value: 'cash_vault', label: 'خزنة نقدية' },
              { value: 'investment', label: 'استثمار' },
              { value: 'other', label: 'أخرى' },
            ]}
          />
          <Input placeholder="اسم البنك (إن وجد)" value={form.bankName} onChange={(e) => setForm({ ...form, bankName: e.target.value })} />
          <Input placeholder="رقم حساب الدفتر الأستاذ (GL)" value={form.glAccountId} onChange={(e) => setForm({ ...form, glAccountId: e.target.value })} />
          <Select
            label="العملة"
            value={form.currency}
            onChange={(e) => setForm({ ...form, currency: e.target.value })}
            options={[
              { value: 'SAR', label: 'ريال سعودي' },
              { value: 'USD', label: 'دولار أمريكي' },
              { value: 'EUR', label: 'يورو' },
              { value: 'EGP', label: 'جنيه مصري' },
            ]}
          />
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={form.isDefault} onChange={(e) => setForm({ ...form, isDefault: e.target.checked })} />
            الحساب الافتراضي
          </label>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setFormOpen(false)}>إلغاء</Button>
            <Button onClick={submitCreate}>إنشاء</Button>
          </div>
        </div>
      </Modal>

      <Modal isOpen={!!editTarget} onClose={() => { setEditTarget(null); setForm(emptyForm); }} title="تعديل الحساب" size="lg">
        <div className="space-y-4">
          <Input placeholder="رقم الحساب" value={form.accountNumber} onChange={(e) => setForm({ ...form, accountNumber: e.target.value })} disabled />
          <Input placeholder="اسم الحساب" value={form.accountName} onChange={(e) => setForm({ ...form, accountName: e.target.value })} />
          <Input placeholder="الاسم بالعربي" value={form.nameAr} onChange={(e) => setForm({ ...form, nameAr: e.target.value })} />
          <Select
            label="نوع الحساب"
            value={form.type}
            onChange={(e) => setForm({ ...form, type: e.target.value })}
            options={[
              { value: 'bank', label: 'بنك' },
              { value: 'cash_vault', label: 'خزنة نقدية' },
              { value: 'investment', label: 'استثمار' },
              { value: 'other', label: 'أخرى' },
            ]}
          />
          <Input placeholder="اسم البنك (إن وجد)" value={form.bankName} onChange={(e) => setForm({ ...form, bankName: e.target.value })} />
          <Input placeholder="رقم حساب الدفتر الأستاذ (GL)" value={form.glAccountId} onChange={(e) => setForm({ ...form, glAccountId: e.target.value })} />
          <Select
            label="العملة"
            value={form.currency}
            onChange={(e) => setForm({ ...form, currency: e.target.value })}
            options={[
              { value: 'SAR', label: 'ريال سعودي' },
              { value: 'USD', label: 'دولار أمريكي' },
              { value: 'EUR', label: 'يورو' },
              { value: 'EGP', label: 'جنيه مصري' },
            ]}
          />
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={form.isDefault} onChange={(e) => setForm({ ...form, isDefault: e.target.checked })} />
            الحساب الافتراضي
          </label>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => { setEditTarget(null); setForm(emptyForm); }}>إلغاء</Button>
            <Button onClick={submitEdit}>حفظ التعديلات</Button>
          </div>
        </div>
      </Modal>
    </Card>
  );
}
