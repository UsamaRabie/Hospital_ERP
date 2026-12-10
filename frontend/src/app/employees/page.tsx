'use client';
import RowActions from '@/components/shared/RowActions';

import { useCallback, useEffect, useState } from 'react';
import { DashboardLayout } from '@/components/shared/DashboardLayout';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Modal } from '@/components/ui/modal';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { employeeApi } from '@/lib/api';
import { useDebouncedValue } from '@/lib/useDebouncedValue';
import { useAppSelector } from '@/hooks/redux';
import { hasAnyPermission, PERMISSIONS } from '@/lib/permissions';
import { formatPrice } from '@/lib/utils';
import toast from 'react-hot-toast';
import { Briefcase, UserPlus, Pencil, Power } from 'lucide-react';

const statusLabels: Record<string, string> = {
  active: 'نشط',
  suspended: 'موقوف',
  on_leave: 'في إجازة',
  terminated: 'منتهية خدماته',
};

export default function EmployeesPage() {
  const user = useAppSelector((s) => s.auth.user);
  const canSeeSalary = hasAnyPermission(user?.permissions, [PERMISSIONS.SALARIES_VIEW]);
  const canCreate = hasAnyPermission(user?.permissions, [PERMISSIONS.EMPLOYEES_CREATE]);
  const canUpdate = hasAnyPermission(user?.permissions, [PERMISSIONS.EMPLOYEES_UPDATE]);

  const [employees, setEmployees] = useState<any[]>([]);
  const [canSeeSalaryServer, setCanSeeSalaryServer] = useState(false);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search, 300);
  const [createOpen, setCreateOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const todayStr = new Date().toISOString().slice(0, 10);
  const [form, setForm] = useState({
    name: '', nameEn: '', email: '', phone: '', position: '',
    joiningDate: todayStr, contractType: 'full_time', nationalId: '', salary: '',
    createAccount: false, accountRole: 'receptionist', accountPassword: '',
  });
  const [editing, setEditing] = useState<any>(null);

  const load = useCallback(() => {
    setLoading(true);
    employeeApi.getAll(debouncedSearch ? { search: debouncedSearch } : {})
      .then((res) => {
        setEmployees(res.data.employees || []);
        setCanSeeSalaryServer(!!res.data.canSeeSalary);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [debouncedSearch]);

  useEffect(() => { load(); }, [load]);

  const submitCreate = async () => {
    if (!form.name || !form.position) {
      toast.error('الاسم والمسمى الوظيفي مطلوبان');
      return;
    }
    if (form.createAccount && (!form.email || form.accountPassword.length < 6)) {
      toast.error('بريد وكلمة مرور صحيحة مطلوبة لإنشاء حساب دخول');
      return;
    }
    setSaving(true);
    try {
      await employeeApi.create({
        ...form,
        salary: Number(form.salary) || undefined,
        joiningDate: new Date(form.joiningDate),
        accountPassword: form.createAccount ? form.accountPassword : undefined,
      });
      toast.success('تم إضافة الموظف');
      setCreateOpen(false);
      setForm({ name: '', nameEn: '', email: '', phone: '', position: '', joiningDate: todayStr, contractType: 'full_time', nationalId: '', salary: '', createAccount: false, accountRole: 'receptionist', accountPassword: '' });
      load();
    } catch { /* handled */ } finally {
      setSaving(false);
    }
  };

  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'accountant']}>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold flex items-center gap-2"><Briefcase className="h-6 w-6 text-primary" /> الموظفون</h1>
            <p className="text-muted-foreground mt-1 text-sm">{employees.length} موظف</p>
          </div>
          {canCreate && <Button onClick={() => setCreateOpen(true)}><UserPlus className="h-4 w-4 ml-1" /> موظف جديد</Button>}
        </div>

        <div className="relative max-w-md">
          <input
            placeholder="بحث بالاسم"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full h-10 rounded-lg border border-input bg-background px-3 text-sm"
          />
        </div>

        {loading ? (
          <Card><CardContent className="p-10 text-center"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto" /></CardContent></Card>
        ) : (
          <Card>
            <CardContent className="p-0">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-muted-foreground">
                    <th className="p-3 text-right font-medium">الموظف</th>
                    <th className="p-3 text-right font-medium">الوظيفة</th>
                    <th className="p-3 text-right font-medium">الحالة</th>
                    {(canSeeSalary || canSeeSalaryServer) && <th className="p-3 text-right font-medium">الراتب</th>}
                    <th className="p-3"></th>
                  </tr>
                </thead>
                <tbody>
                  {employees.map((e) => (
                    <tr key={e._id} className="border-b last:border-0 hover:bg-muted/40">
                      <td className="p-3">
                        <p className="font-medium">{e.name}</p>
                        <p className="text-xs text-muted-foreground" dir="ltr">{e.employeeCode}</p>
                      </td>
                      <td className="p-3 text-muted-foreground">{e.position}</td>
                      <td className="p-3"><Badge variant={e.employmentStatus === 'active' ? 'default' : 'outline'}>{statusLabels[e.employmentStatus]}</Badge></td>
                      {(canSeeSalary || canSeeSalaryServer) && (
                        <td className="p-3 font-semibold">{e.salary ? `${formatPrice(e.salary)}` : '—'}</td>
                      )}
                      <td className="p-3"><RowActions>
                          {canUpdate && (
                            <>
                              <Button size="sm" variant="ghost" onClick={() => setEditing(e)}><Pencil className="h-4 w-4" /></Button>
                              {e.employmentStatus === 'active' ? (
                                <Button size="sm" variant="ghost" className="text-destructive"
                                  onClick={() => employeeApi.update(e._id, { employmentStatus: 'suspended' }).then(load).catch(() => {})}>
                                  <Power className="h-4 w-4" />
                                </Button>
                              ) : (
                                <Button size="sm" variant="ghost"
                                  onClick={() => employeeApi.update(e._id, { employmentStatus: 'active' }).then(load).catch(() => {})}>
                                  <Power className="h-4 w-4" />
                                </Button>
                              )}
                            </>
                          )}
                        </RowActions>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>
        )}

        {/* Create */}
        <Modal isOpen={createOpen} onClose={() => setCreateOpen(false)} title="إضافة موظف">
          <div className="space-y-3 max-h-[70vh] overflow-y-auto pl-1">
            <Input label="الاسم الكامل *" value={form.name} onChange={(e: any) => setForm({ ...form, name: e.target.value })} />
            <Input label="المسمى الوظيفي *" value={form.position} onChange={(e: any) => setForm({ ...form, position: e.target.value })} />
            <Input label="الهاتف (اختياري)" dir="ltr" value={form.phone} onChange={(e: any) => setForm({ ...form, phone: e.target.value })} />
            <Input label="الرقم القومي (اختياري)" dir="ltr" value={form.nationalId} onChange={(e: any) => setForm({ ...form, nationalId: e.target.value })} />
            <div className="grid grid-cols-2 gap-3">
              <Select
                label="نوع العقد"
                value={form.contractType}
                onChange={(e: any) => setForm({ ...form, contractType: e.target.value })}
                options={[
                  { value: 'full_time', label: 'دوام كامل' },
                  { value: 'part_time', label: 'دوام جزئي' },
                  { value: 'contract', label: 'عقد' },
                ]}
              />
              <Input label="تاريخ التعيين" type="date" value={form.joiningDate} onChange={(e: any) => setForm({ ...form, joiningDate: e.target.value })} />
            </div>
            <Input label="الراتب الشهري (اختياري)" type="number" value={form.salary} onChange={(e: any) => setForm({ ...form, salary: e.target.value })} />

            <label className="flex items-center gap-2 text-sm pt-2">
              <input type="checkbox" checked={form.createAccount} onChange={(e) => setForm({ ...form, createAccount: e.target.checked })} className="rounded" />
              إنشاء حساب دخول للنظام
            </label>
            {form.createAccount && (
              <div className="grid grid-cols-2 gap-3 p-3 border rounded-lg">
                <Input label="بريد الحساب *" type="email" dir="ltr" value={form.email} onChange={(e: any) => setForm({ ...form, email: e.target.value })} />
                <Input label="كلمة المرور *" dir="ltr" value={form.accountPassword} onChange={(e: any) => setForm({ ...form, accountPassword: e.target.value })} />
                <Select
                  label="دور الحساب"
                  value={form.accountRole}
                  onChange={(e: any) => setForm({ ...form, accountRole: e.target.value })}
                  options={[
                    { value: 'receptionist', label: 'استقبال' },
                    { value: 'nurse', label: 'تمريض' },
                    { value: 'accountant', label: 'محاسبة' },
                  ]}
                />
              </div>
            )}

            <div className="flex gap-2 justify-end pt-2">
              <Button variant="outline" onClick={() => setCreateOpen(false)}>إلغاء</Button>
              <Button loading={saving} onClick={submitCreate}>حفظ</Button>
            </div>
          </div>
        </Modal>

        {/* Edit */}
        <Modal isOpen={!!editing} onClose={() => setEditing(null)} title={`تعديل — ${editing?.name || ''}`}>
          {editing && (
            <div className="space-y-3">
              <Input label="الاسم" value={editing.name} onChange={(e: any) => setEditing({ ...editing, name: e.target.value })} />
              <Input label="المسمى الوظيفي" value={editing.position} onChange={(e: any) => setEditing({ ...editing, position: e.target.value })} />
              {canSeeSalary && (
                <Input label="الراتب" type="number" value={editing.salary ?? ''} onChange={(e: any) => setEditing({ ...editing, salary: Number(e.target.value) })} />
              )}
              <Select
                label="حالة العمل"
                value={editing.employmentStatus}
                onChange={(e: any) => setEditing({ ...editing, employmentStatus: e.target.value })}
                options={Object.entries(statusLabels).map(([value, label]) => ({ value, label }))}
              />
              <div className="flex gap-2 justify-end pt-2">
                <Button variant="outline" onClick={() => setEditing(null)}>إلغاء</Button>
                <Button loading={saving}
                  onClick={async () => {
                    setSaving(true);
                    try {
                      await employeeApi.update(editing._id, {
                        name: editing.name,
                        position: editing.position,
                        ...(canSeeSalary ? { salary: editing.salary } : {}),
                        employmentStatus: editing.employmentStatus,
                      });
                      toast.success('تم التحديث');
                      setEditing(null);
                      load();
                    } catch { /* handled */ } finally {
                      setSaving(false);
                    }
                  }}>
                  حفظ
                </Button>
              </div>
            </div>
          )}
        </Modal>
      </div>
    </DashboardLayout>
  );
}
