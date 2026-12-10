'use client';
import RowActions from '@/components/shared/RowActions';
import { NUMBER_LOCALE } from '@/lib/format';

import { useCallback, useEffect, useState } from 'react';
import { DashboardLayout } from '@/components/shared/DashboardLayout';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Modal } from '@/components/ui/modal';
import Pagination, { PaginationState } from '@/components/shared/Pagination';
import { servicesApi } from '@/lib/api';
import toast from 'react-hot-toast';
import { BriefcaseMedical, Plus, Pencil, Power, Trash2 } from 'lucide-react';

const categoryLabels: Record<string, string> = {
  consultation: 'استشارة',
  lab: 'تحاليل',
  imaging: 'أشعة',
  procedure: 'إجراء',
  other: 'أخرى',
};

const fmt = (n: number) => Number(n ?? 0).toLocaleString(NUMBER_LOCALE, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

interface ServiceRow {
  _id: string;
  code: string;
  name: string;
  description?: string;
  category: string;
  defaultPrice: number;
  currency: string;
  active: boolean;
}

const emptyForm = { code: '', name: '', category: 'consultation', defaultPrice: '', description: '' };

export default function AdminServicesPage() {
  const [rows, setRows] = useState<ServiceRow[]>([]);
  const [pagination, setPagination] = useState<PaginationState>({ page: 1, pages: 1, total: 0 });
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [loading, setLoading] = useState(true);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<ServiceRow | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);

  const load = useCallback(() => {
    setLoading(true);
    const params: Record<string, string | number> = { page, limit: 20 };
    if (search.trim()) params.q = search.trim();
    if (categoryFilter) params.category = categoryFilter;
    servicesApi.list(params)
      .then((res) => {
        setRows(res.data.services || []);
        setPagination({
          page: res.data.pagination?.page || page,
          pages: res.data.pagination?.pages || 1,
          total: res.data.pagination?.total || 0,
        });
      })
      .catch(() => toast.error('تعذر تحميل الخدمات'))
      .finally(() => setLoading(false));
  }, [page, search, categoryFilter]);

  useEffect(() => { load(); }, [load]);

  const openCreate = () => {
    setEditing(null);
    setForm(emptyForm);
    setFormOpen(true);
  };

  const openEdit = (svc: ServiceRow) => {
    setEditing(svc);
    setForm({ code: svc.code, name: svc.name, category: svc.category, defaultPrice: String(svc.defaultPrice), description: svc.description || '' });
    setFormOpen(true);
  };

  const save = async () => {
    if (form.code.trim().length < 2 || form.name.trim().length < 2 || !Number.isFinite(Number(form.defaultPrice)) || Number(form.defaultPrice) < 0) {
      toast.error('أكمل الكود والاسم والسعر');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        code: form.code.trim(),
        name: form.name.trim(),
        category: form.category,
        defaultPrice: Number(form.defaultPrice),
        description: form.description.trim() || undefined,
      };
      if (editing) await servicesApi.update(editing._id, payload);
      else await servicesApi.create(payload);
      toast.success(editing ? 'تم تحديث الخدمة' : 'تمت إضافة الخدمة');
      setFormOpen(false);
      load();
    } catch (e: unknown) {
      const msg = (e as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(msg || 'تعذر الحفظ');
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (svc: ServiceRow) => {
    try {
      await servicesApi.setStatus(svc._id, !svc.active);
      toast.success(svc.active ? 'تم إيقاف الخدمة' : 'تم تنشيط الخدمة');
      load();
    } catch {
      toast.error('تعذر التغيير');
    }
  };

  const remove = async (svc: ServiceRow) => {
    try {
      await servicesApi.remove(svc._id);
      toast.success('تم حذف الخدمة');
      load();
    } catch {
      toast.error('لا تُحذف خدمة مستخدمة في فواتير — أوقفها بدلاً من ذلك');
    }
  };

  return (
    <DashboardLayout allowedRoles={['hospital_admin']}>
      <div className="space-y-6">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div>
            <h1 className="text-2xl font-bold flex items-center gap-2"><BriefcaseMedical className="h-6 w-6 text-primary" /> كتالوج الخدمات</h1>
            <p className="text-muted-foreground mt-1 text-sm">أسعار موحدة لكل الفروع — الفواتير تُسعَّر من هنا فقط</p>
          </div>
          <Button onClick={openCreate}><Plus className="h-4 w-4 ml-1" /> خدمة جديدة</Button>
        </div>

        <div className="flex flex-wrap gap-3">
          <Input
            placeholder="ابحث بالكود أو الاسم..."
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            className="max-w-xs"
          />
          <Select
            placeholder="كل التصنيفات"
            value={categoryFilter}
            onChange={(e) => { setCategoryFilter(e.target.value); setPage(1); }}
            options={[
              { value: '', label: 'كل التصنيفات' },
              ...Object.entries(categoryLabels).map(([v, l]) => ({ value: v, label: l })),
            ]}
            className="max-w-[180px]"
          />
        </div>

        <Card>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b bg-muted/40 text-muted-foreground">
                    <th className="p-3 text-right">الكود</th>
                    <th className="p-3 text-right">الاسم</th>
                    <th className="p-3 text-right">التصنيف</th>
                    <th className="p-3 text-right">السعر</th>
                    <th className="p-3 text-right">الحالة</th>
                    <th className="p-3 text-right">إجراءات</th>
                  </tr>
                </thead>
                <tbody>
                  {loading && (
                    <tr><td colSpan={6} className="p-6 text-center text-muted-foreground">...جاري التحميل</td></tr>
                  )}
                  {!loading && rows.length === 0 && (
                    <tr><td colSpan={6} className="p-6 text-center text-muted-foreground">لا توجد خدمات — أضف أول خدمة</td></tr>
                  )}
                  {rows.map((svc) => (
                    <tr key={svc._id} className="border-b last:border-0 hover:bg-muted/30">
                      <td className="p-3 font-mono">{svc.code}</td>
                      <td className="p-3">{svc.name}</td>
                      <td className="p-3">{categoryLabels[svc.category] || svc.category}</td>
                      <td className="p-3 font-semibold">{fmt(svc.defaultPrice)} {svc.currency}</td>
                      <td className="p-3">
                        <span className={`px-2 py-1 rounded-full text-xs ${svc.active ? 'bg-green-100 text-green-700' : 'bg-slate-100 text-slate-600'}`}>
                          {svc.active ? 'مفعلة' : 'موقوفة'}
                        </span>
                      </td>
                      <td className="p-3"><RowActions>
                          <Button variant="ghost" size="sm" onClick={() => openEdit(svc)}><Pencil className="h-4 w-4" /></Button>
                          <Button variant="ghost" size="sm" onClick={() => toggleActive(svc)}><Power className="h-4 w-4" /></Button>
                          <Button variant="ghost" size="sm" onClick={() => remove(svc)}><Trash2 className="h-4 w-4 text-destructive" /></Button>
                        </RowActions>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>

        <Pagination {...pagination} onChange={setPage} label="خدمة" />

        <Modal isOpen={formOpen} onClose={() => setFormOpen(false)} title={editing ? 'تعديل خدمة' : 'خدمة جديدة'}>
          <div className="space-y-4">
            <Input
              placeholder="الكود (لاتيني، مثل CONSULTATION)"
              value={form.code}
              disabled={!!editing}
              onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
            />
            <Input placeholder="اسم الخدمة" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <Select
              label="التصنيف"
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value })}
              options={Object.entries(categoryLabels).map(([v, l]) => ({ value: v, label: l }))}
            />
            <Input
              type="number"
              min="0"
              step="0.01"
              placeholder="السعر الافتراضي"
              value={form.defaultPrice}
              onChange={(e) => setForm({ ...form, defaultPrice: e.target.value })}
            />
            <Input
              placeholder="وصف (اختياري)"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
            />
            <Button className="w-full" onClick={save} disabled={saving}>{saving ? '...جاري الحفظ' : 'حفظ'}</Button>
          </div>
        </Modal>
      </div>
    </DashboardLayout>
  );
}
