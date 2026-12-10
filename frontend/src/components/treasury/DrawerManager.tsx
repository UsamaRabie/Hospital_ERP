'use client';
import RowActions from '@/components/shared/RowActions';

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
import { Warehouse, PlusCircle, Pencil, ToggleLeft } from 'lucide-react';

interface Drawer {
  _id: string;
  drawerNumber: string;
  drawerName: string;
  nameAr?: string;
  location: string;
  defaultCurrency: string;
  maxBalance?: number;
  status: string;
}

const statusBadge = (s: string) => {
  const map: Record<string, { label: string; variant: 'default' | 'secondary' | 'destructive' | 'outline' }> = {
    active: { label: 'نشط', variant: 'default' },
    inactive: { label: 'غير نشط', variant: 'secondary' },
  };
  const info = map[s] || { label: s, variant: 'secondary' as const };
  return <Badge variant={info.variant}>{info.label}</Badge>;
};

const emptyForm = { drawerNumber: '', drawerName: '', nameAr: '', location: '', defaultCurrency: 'SAR', maxBalance: '' };

export default function DrawerManager() {
  const user = useAppSelector((s) => s.auth.user);
  const canManage = hasPermission(user?.permissions, PERMISSIONS.TREASURY_MANAGE_DRAWERS);
  const canView = hasPermission(user?.permissions, PERMISSIONS.TREASURY_VIEW);

  const [rows, setRows] = useState<Drawer[]>([]);
  const [pagination, setPagination] = useState<PaginationState>({ page: 1, pages: 1, total: 0 });
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [editTarget, setEditTarget] = useState<Drawer | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    const params: Record<string, string | number> = { page, limit: 20 };
    if (statusFilter) params.status = statusFilter;
    treasuryApi.listDrawers(params)
      .then((res) => {
        setRows(res.data.drawers || []);
        setPagination({
          page: res.data.pagination?.page || page,
          pages: res.data.pagination?.pages || 1,
          total: res.data.pagination?.total || 0,
        });
      })
      .catch(() => toast.error('تعذر تحميل الخزائن'))
      .finally(() => setLoading(false));
  }, [page, statusFilter]);

  useEffect(() => { void load(); }, [load]);

  const submitCreate = async () => {
    if (!form.drawerNumber.trim()) return toast.error('رقم الخزنة مطلوب');
    if (!form.drawerName.trim()) return toast.error('اسم الخزنة مطلوب');
    try {
      await treasuryApi.createDrawer(form as unknown as Record<string, unknown>);
      toast.success('تم إنشاء الخزنة بنجاح');
      setFormOpen(false);
      setForm(emptyForm);
      void load();
    } catch (e: unknown) {
      const msg = (e as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(msg || 'خطأ في إنشاء الخزنة');
    }
  };

  const submitEdit = async () => {
    if (!editTarget) return;
    if (!form.drawerName.trim()) return toast.error('اسم الخزنة مطلوب');
    try {
      await treasuryApi.updateDrawer(editTarget._id, form as unknown as Record<string, unknown>);
      toast.success('تم تحديث الخزنة بنجاح');
      setEditTarget(null);
      setForm(emptyForm);
      void load();
    } catch (e: unknown) {
      const msg = (e as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(msg || 'خطأ في تحديث الخزنة');
    }
  };

  const openEdit = (d: Drawer) => {
    setForm({
      drawerNumber: d.drawerNumber,
      drawerName: d.drawerName,
      nameAr: d.nameAr || '',
      location: d.location,
      defaultCurrency: d.defaultCurrency,
      maxBalance: d.maxBalance ? String(d.maxBalance) : '',
    });
    setEditTarget(d);
  };

  if (!canView) return null;

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle className="text-base flex items-center gap-2">
          <Warehouse className="h-5 w-5 text-primary" /> إدارة الخزائن النقدية
        </CardTitle>
        {canManage && (
          <Button size="sm" onClick={() => { setForm(emptyForm); setFormOpen(true); }}>
            <PlusCircle className="h-4 w-4 mr-1" /> خزنة جديدة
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
              { value: 'active', label: 'نشط' },
              { value: 'inactive', label: 'غير نشط' },
            ]}
            className="max-w-[180px]"
          />
        </div>

        {loading ? (
          <div className="py-12 text-center text-muted-foreground">جارٍ التحميل...</div>
        ) : rows.length === 0 ? (
          <div className="py-12 text-center text-muted-foreground">لا توجد خزائن مسجلة</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-muted-foreground">
                  <th className="text-right py-2 px-3 font-medium">رقم الخزنة</th>
                  <th className="text-right py-2 px-3 font-medium">اسم الخزنة</th>
                  <th className="text-right py-2 px-3 font-medium">الموقع</th>
                  <th className="text-right py-2 px-3 font-medium">العملة</th>
                  <th className="text-right py-2 px-3 font-medium">الحالة</th>
                  <th className="text-right py-2 px-3 font-medium">إجراءات</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r._id} className="border-b hover:bg-muted/30">
                    <td className="py-2 px-3 font-mono">{r.drawerNumber}</td>
                    <td className="py-2 px-3">{r.drawerName}</td>
                    <td className="py-2 px-3">{r.location}</td>
                    <td className="py-2 px-3">{r.defaultCurrency}</td>
                    <td className="py-2 px-3">{statusBadge(r.status)}</td>
                    <td className="py-2 px-3"><RowActions>
                      {canManage && (
                        <Button variant="ghost" size="sm" onClick={() => openEdit(r)}>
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

        <Pagination {...pagination} onChange={setPage} label="خزنة" />
      </CardContent>

      <Modal isOpen={formOpen} onClose={() => setFormOpen(false)} title="خزنة جديدة" size="lg">
        <div className="space-y-4">
          <Input placeholder="رقم الخزنة" value={form.drawerNumber} onChange={(e) => setForm({ ...form, drawerNumber: e.target.value })} />
          <Input placeholder="اسم الخزنة" value={form.drawerName} onChange={(e) => setForm({ ...form, drawerName: e.target.value })} />
          <Input placeholder="الاسم بالعربي" value={form.nameAr} onChange={(e) => setForm({ ...form, nameAr: e.target.value })} />
          <Input placeholder="الموقع" value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} />
          <Select
            label="العملة الافتراضية"
            value={form.defaultCurrency}
            onChange={(e) => setForm({ ...form, defaultCurrency: e.target.value })}
            options={[
              { value: 'SAR', label: 'ريال سعودي' },
              { value: 'USD', label: 'دولار أمريكي' },
              { value: 'EUR', label: 'يورو' },
              { value: 'EGP', label: 'جنيه مصري' },
            ]}
          />
          <Input type="number" min="0" placeholder="الحد الأقصى للرصيد" value={form.maxBalance} onChange={(e) => setForm({ ...form, maxBalance: e.target.value })} />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setFormOpen(false)}>إلغاء</Button>
            <Button onClick={submitCreate}>إنشاء</Button>
          </div>
        </div>
      </Modal>

      <Modal isOpen={!!editTarget} onClose={() => { setEditTarget(null); setForm(emptyForm); }} title="تعديل الخزنة" size="lg">
        <div className="space-y-4">
          <Input placeholder="رقم الخزنة" value={form.drawerNumber} onChange={(e) => setForm({ ...form, drawerNumber: e.target.value })} disabled />
          <Input placeholder="اسم الخزنة" value={form.drawerName} onChange={(e) => setForm({ ...form, drawerName: e.target.value })} />
          <Input placeholder="الاسم بالعربي" value={form.nameAr} onChange={(e) => setForm({ ...form, nameAr: e.target.value })} />
          <Input placeholder="الموقع" value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} />
          <Select
            label="العملة الافتراضية"
            value={form.defaultCurrency}
            onChange={(e) => setForm({ ...form, defaultCurrency: e.target.value })}
            options={[
              { value: 'SAR', label: 'ريال سعودي' },
              { value: 'USD', label: 'دولار أمريكي' },
              { value: 'EUR', label: 'يورو' },
              { value: 'EGP', label: 'جنيه مصري' },
            ]}
          />
          <Input type="number" min="0" placeholder="الحد الأقصى للرصيد" value={form.maxBalance} onChange={(e) => setForm({ ...form, maxBalance: e.target.value })} />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => { setEditTarget(null); setForm(emptyForm); }}>إلغاء</Button>
            <Button onClick={submitEdit}>حفظ التعديلات</Button>
          </div>
        </div>
      </Modal>
    </Card>
  );
}
