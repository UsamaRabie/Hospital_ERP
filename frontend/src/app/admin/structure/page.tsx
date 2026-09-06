'use client';

import { useCallback, useEffect, useState } from 'react';
import { DashboardLayout } from '@/components/shared/DashboardLayout';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/modal';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { hospitalApi } from '@/lib/api';
import { useAppSelector } from '@/hooks/redux';
import { hasAnyPermission, PERMISSIONS } from '@/lib/permissions';
import toast from 'react-hot-toast';
import { Building2, Plus, Pencil, Trash2, Network } from 'lucide-react';

type Tab = 'departments' | 'specialties' | 'branches';

export default function HospitalStructurePage() {
  const user = useAppSelector((s) => s.auth.user);
  const canManage = hasAnyPermission(user?.permissions, [PERMISSIONS.DEPARTMENTS_MANAGE]) ||
    hasAnyPermission(user?.permissions, [PERMISSIONS.SPECIALTIES_MANAGE]);

  const [tab, setTab] = useState<Tab>('departments');
  const [departments, setDepartments] = useState<any[]>([]);
  const [specialties, setSpecialties] = useState<any[]>([]);
  const [branches, setBranches] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<{ name: string; description: ''; department: ''; location: ''; doctorsCount: '' }>({
    name: '', description: '', department: '', location: '', doctorsCount: '',
  });

  const load = useCallback(() => {
    setLoading(true);
    Promise.all([
      hospitalApi.getDepartments().catch(() => ({ data: { departments: [] } })),
      hospitalApi.listSpecialties().catch(() => ({ data: { specialties: [] } })),
      hospitalApi.getBranches().catch(() => ({ data: { branches: [] } })),
    ])
      .then(([d, s, b]) => {
        setDepartments(d.data.departments || d.data || []);
        setSpecialties(s.data.specialties || s.data || []);
        setBranches(b.data.branches || b.data || []);
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  const openCreate = () => {
    setEditing(null);
    setForm({ name: '', description: '', department: tab === 'specialties' && departments[0]?._id ? departments[0]._id : '', location: '', doctorsCount: '' });
    setModalOpen(true);
  };

  const openEdit = (item: any) => {
    setEditing(item);
    setForm({
      name: item.name || '',
      description: item.description || '',
      department: typeof item.department === 'object' ? item.department?._id : item.department || '',
      location: item.location || '',
      doctorsCount: '',
    });
    setModalOpen(true);
  };

  const submit = async () => {
    if (!form.name.trim()) {
      toast.error('الاسم مطلوب');
      return;
    }
    setSaving(true);
    try {
      if (tab === 'departments') {
        const payload = { name: form.name, description: form.description || undefined };
        if (editing) await hospitalApi.updateDepartment(editing._id, payload);
        else await hospitalApi.createDepartment(payload);
      } else if (tab === 'specialties') {
        const payload = { name: form.name, description: form.description || undefined, department: form.department || undefined };
        if (editing) await hospitalApi.updateSpecialty(editing._id, payload);
        else await hospitalApi.createSpecialty(payload);
      } else {
        const payload = { name: form.name, location: form.location || undefined };
        if (editing) await hospitalApi.updateBranch(editing._id, payload);
        else await hospitalApi.createBranch(payload);
      }
      toast.success('تم الحفظ');
      setModalOpen(false);
      load();
    } catch { /* handled */ }
    finally { setSaving(false); }
  };

  const remove = async (item: any) => {
    if (!confirm(`هل أنت متأكد من حذف "${item.name}"؟`)) return;
    try {
      if (tab === 'departments') await hospitalApi.deleteDepartment(item._id);
      else if (tab === 'specialties') await hospitalApi.deleteSpecialty(item._id);
      else await hospitalApi.deleteBranch(item._id);
      toast.success('تم الحذف');
      load();
    } catch { /* handled */ }
  };

  const tabs: { key: Tab; label: string; icon: React.ReactNode }[] = [
    { key: 'departments', label: 'الأقسام', icon: <Network className="h-4 w-4" /> },
    { key: 'specialties', label: 'التخصصات', icon: <Building2 className="h-4 w-4" /> },
    { key: 'branches', label: 'الفروع', icon: <Building2 className="h-4 w-4" /> },
  ];

  const items = tab === 'departments' ? departments : tab === 'specialties' ? specialties : branches;

  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'super_admin']}>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold">هيكل المستشفى</h1>
            <p className="text-muted-foreground mt-1 text-sm">إدارة الأقسام والتخصصات والفروع</p>
          </div>
          {canManage && <Button onClick={openCreate}><Plus className="h-4 w-4 ml-1" /> إضافة</Button>}
        </div>

        <div className="flex gap-2 border-b pb-1">
          {tabs.map((t) => (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                tab === t.key ? 'bg-primary/10 text-primary' : 'text-muted-foreground hover:bg-muted/60'
              }`}
            >
              {t.icon} {t.label}
            </button>
          ))}
        </div>

        {loading ? (
          <Card><CardContent className="p-10 text-center"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto" /></CardContent></Card>
        ) : items.length === 0 ? (
          <Card><CardContent className="p-10 text-center text-muted-foreground">لا توجد بيانات</CardContent></Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {items.map((item) => (
              <Card key={item._id}>
                <CardContent className="p-4 flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold">{item.name}</p>
                    {item.description && <p className="text-xs text-muted-foreground mt-0.5 line-clamp-2">{item.description}</p>}
                    {tab === 'specialties' && (
                      <p className="text-xs text-primary mt-1">
                        {(typeof item.department === 'object' ? item.department?.name : departments.find((d) => d._id === item.department)?.name) || 'بدون قسم'}
                        {item.doctorsCount !== undefined ? ` • ${item.doctorsCount} طبيب` : ''}
                      </p>
                    )}
                    {tab === 'branches' && item.location && (
                      <p className="text-xs text-muted-foreground mt-1">{item.location}</p>
                    )}
                  </div>
                  {canManage && (
                    <div className="flex gap-1 shrink-0">
                      <Button size="sm" variant="ghost" onClick={() => openEdit(item)}><Pencil className="h-3.5 w-3.5" /></Button>
                      <Button size="sm" variant="ghost" className="text-destructive" onClick={() => remove(item)}><Trash2 className="h-3.5 w-3.5" /></Button>
                    </div>
                  )}
                </CardContent>
              </Card>
            ))}
          </div>
        )}

        <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title={`${editing ? 'تعديل' : 'إضافة'} ${tabs.find((t) => t.key === tab)?.label}`}>
          <div className="space-y-3">
            <Input label="الاسم *" value={form.name} onChange={(e: any) => setForm({ ...form, name: e.target.value })} />
            {tab !== 'branches' && (
              <Input label="الوصف (اختياري)" value={form.description} onChange={(e: any) => setForm({ ...form, description: e.target.value })} />
            )}
            {tab === 'specialties' && (
              <Select
                label="القسم"
                value={form.department}
                onChange={(e: any) => setForm({ ...form, department: e.target.value })}
                placeholder="اختر القسم (اختياري)"
                options={departments.map((d) => ({ value: d._id, label: d.name }))}
              />
            )}
            {tab === 'branches' && (
              <Input label="الموقع" value={form.location} onChange={(e: any) => setForm({ ...form, location: e.target.value })} />
            )}
            <div className="flex gap-2 justify-end pt-2">
              <Button variant="outline" onClick={() => setModalOpen(false)}>إلغاء</Button>
              <Button loading={saving} onClick={submit}>حفظ</Button>
            </div>
          </div>
        </Modal>
      </div>
    </DashboardLayout>
  );
}
