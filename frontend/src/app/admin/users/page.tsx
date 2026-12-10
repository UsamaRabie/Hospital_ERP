'use client';
import { DATE_LOCALE } from '@/lib/format';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { Ban, Check, Search, UserPlus, Building2, Save, AlertCircle } from 'lucide-react';
import { DashboardLayout } from '@/components/shared/DashboardLayout';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Avatar } from '@/components/ui/avatar';
import { Skeleton } from '@/components/ui/skeleton';
import { Modal } from '@/components/ui/modal';
import { adminApi, hospitalApi } from '@/lib/api';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';
import { useAppSelector } from '@/hooks/redux';
import { refreshHospitalNames, useHospitalNames } from '@/lib/useHospitalName';
import Pagination from '@/components/shared/Pagination';
import toast from 'react-hot-toast';

/* Every staff role the admin can provision from this screen. Patients are not
   here: they register themselves. Doctors get a minimal profile on creation and
   are flagged until their specialty is filled in on /admin/doctors. */
const STAFF_ROLES = [
  { value: 'hospital_admin', label: 'مدير المستشفى' },
  { value: 'doctor', label: 'طبيب' },
  { value: 'nurse', label: 'تمريض' },
  { value: 'receptionist', label: 'استقبال' },
  { value: 'accountant', label: 'محاسب' },
  { value: 'cashier', label: 'أمين خزينة' },
  { value: 'pharmacist', label: 'صيدلي' },
  { value: 'lab_technician', label: 'فني مختبر' },
  { value: 'radiology_technician', label: 'فني أشعة' },
  { value: 'insurance_officer', label: 'مسؤول تأمين' },
  { value: 'inventory_manager', label: 'مدير مخزون' },
  { value: 'procurement_officer', label: 'مسؤول مشتريات' },
] as const;

const ROLE_LABELS: Record<string, string> = {
  patient: 'مريض',
  ...Object.fromEntries(STAFF_ROLES.map((r) => [r.value, r.label])),
};

const ROLE_FILTERS = [
  { value: '', label: 'كل الأدوار' },
  ...STAFF_ROLES.map((r) => ({ value: r.value, label: r.label })),
  { value: 'patient', label: 'مرضى' },
];

const PROTECTED_ROLES = ['hospital_admin'];

const EMPTY_FORM = { name: '', email: '', password: '', phone: '', role: 'receptionist' };

export default function AdminUsersPage() {
  const currentUser = useAppSelector((s) => s.auth.user);
  const canManageUsers = hasPermission(currentUser?.permissions, PERMISSIONS.USERS_MANAGE);
  const canManageHospital = hasPermission(currentUser?.permissions, PERMISSIONS.HOSPITAL_SETTINGS_MANAGE);
  const { ar: hospitalName } = useHospitalNames();

  const [users, setUsers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ page: 1, pages: 1, total: 0 });

  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({ ...EMPTY_FORM });
  const [creating, setCreating] = useState(false);

  const [nameDraft, setNameDraft] = useState('');
  const [savingName, setSavingName] = useState(false);

  const loadUsers = useCallback(
    async (role?: string, search?: string, pageNum = 1) => {
      setLoading(true);
      try {
        const params: Record<string, string | number> = { page: pageNum, limit: '20' };
        if (role) params.role = role;
        if (search && search.trim()) params.search = search.trim();
        const res = await adminApi.getAllUsers(params);
        setUsers(res.data.users || []);
        setPagination(res.data.pagination || { page: 1, pages: 1, total: 0 });
      } catch (error) {
        console.error(error);
      } finally {
        setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    const t = setTimeout(() => {
      setPage(1);
      loadUsers(filter, searchQuery, 1);
    }, 300);
    return () => clearTimeout(t);
  }, [filter, searchQuery, loadUsers]);

  useEffect(() => {
    if (hospitalName) setNameDraft(hospitalName);
  }, [hospitalName]);

  const toggleStatus = async (id: string) => {
    try {
      await adminApi.toggleUserStatus(id);
      toast.success('تم تحديث حالة المستخدم');
      loadUsers(filter, searchQuery, page);
    } catch (error) {
      console.error(error);
    }
  };

  const createUser = async () => {
    if (!form.name.trim() || !form.email.trim() || !form.password) {
      toast.error('الاسم والبريد وكلمة المرور مطلوبة');
      return;
    }
    setCreating(true);
    try {
      const res = await adminApi.createUser({
        name: form.name.trim(),
        email: form.email.trim(),
        password: form.password,
        role: form.role,
        ...(form.phone.trim() ? { phone: form.phone.trim() } : {}),
      });
      const code = res.data?.employeeCode;
      toast.success(code ? `تم إنشاء الحساب (${code})` : 'تم إنشاء الحساب');
      setShowCreate(false);
      setForm({ ...EMPTY_FORM });
      loadUsers(filter, searchQuery, 1);
    } catch (error) {
      /* the api interceptor shows the server message */
    } finally {
      setCreating(false);
    }
  };

  const saveHospitalName = async () => {
    const next = nameDraft.trim();
    if (!next) {
      toast.error('اسم المستشفى مطلوب');
      return;
    }
    setSavingName(true);
    try {
      await hospitalApi.updateSettings({ name: next });
      refreshHospitalNames();
      toast.success('تم تحديث اسم المستشفى');
    } catch (error) {
      console.error(error);
    } finally {
      setSavingName(false);
    }
  };

  const isDoctorRole = form.role === 'doctor';

  return (
    <DashboardLayout allowedRoles={['hospital_admin']}>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h1 className="text-3xl font-bold">إدارة المستخدمين</h1>
            <p className="text-muted-foreground mt-1">
              إنشاء حساب دخول لكل دور، وحظر أو تفعيل الحسابات
            </p>
          </div>
          {canManageUsers && (
            <Button onClick={() => setShowCreate(true)}>
              <UserPlus className="h-4 w-4 ml-1" /> إنشاء مستخدم
            </Button>
          )}
        </div>

        {canManageHospital && (
          <Card>
            <CardContent className="p-4">
              <div className="flex flex-col sm:flex-row sm:items-end gap-3">
                <div className="flex-1">
                  <label className="block text-sm font-medium mb-1.5 flex items-center gap-2">
                    <Building2 className="h-4 w-4 text-primary" /> اسم المستشفى
                  </label>
                  <Input value={nameDraft} onChange={(e) => setNameDraft(e.target.value)} />
                  <p className="text-xs text-muted-foreground mt-1.5">
                    الاسم الحالي مؤقت. هذا الحقل يغيّره في كل شاشات النظام والإيصالات ورسائل المواعيد.
                  </p>
                </div>
                <Button variant="outline" onClick={saveHospitalName} disabled={savingName}>
                  <Save className="h-4 w-4 ml-1" /> {savingName ? 'جارٍ الحفظ...' : 'حفظ الاسم'}
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ابحث باسم المستخدم..."
              className="pr-10"
            />
          </div>
          <div className="sm:w-56">
            <Select options={ROLE_FILTERS} value={filter} onChange={(e) => setFilter(e.target.value)} />
          </div>
        </div>

        {loading ? (
          <div className="space-y-4">
            {[1, 2, 3, 4, 5].map((i) => (
              <Skeleton key={i} className="h-20 w-full rounded-xl" />
            ))}
          </div>
        ) : (
          <div className="space-y-3">
            {users.length === 0 && (
              <Card>
                <CardContent className="p-8 text-center text-muted-foreground">
                  لا يوجد مستخدمون مطابقون
                </CardContent>
              </Card>
            )}
            {users.map((u: any) => (
              <Card key={u._id}>
                <CardContent className="p-4 flex items-center gap-4">
                  <Avatar src={u.avatar} alt={u.name} fallback={(u.name || '?')[0]} size="md" />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="font-semibold">{u.name}</h3>
                      <Badge variant={u.isActive ? 'success' : 'destructive'}>
                        {u.isActive ? 'نشط' : 'محظور'}
                      </Badge>
                      <Badge variant="outline">{ROLE_LABELS[u.role] || u.role}</Badge>
                      {u.doctorProfileIncomplete && (
                        <Link href="/admin/doctors">
                          <Badge variant="warning" title="أكمل التخصص والجدول من شاشة إدارة الأطباء">
                            <AlertCircle className="h-3 w-3 ml-1" /> بيانات الطبيب ناقصة
                          </Badge>
                        </Link>
                      )}
                    </div>
                    <p className="text-sm text-muted-foreground">{u.email}</p>
                    <p className="text-xs text-muted-foreground">
                      تاريخ التسجيل: {new Date(u.createdAt).toLocaleDateString(DATE_LOCALE)}
                    </p>
                  </div>
                  {!PROTECTED_ROLES.includes(u.role) && canManageUsers && (
                    <Button
                      size="sm"
                      variant={u.isActive ? 'destructive' : 'outline'}
                      onClick={() => toggleStatus(u._id)}
                    >
                      {u.isActive ? <Ban className="h-4 w-4 ml-1" /> : <Check className="h-4 w-4 ml-1" />}
                      {u.isActive ? 'حظر' : 'إلغاء الحظر'}
                    </Button>
                  )}
                </CardContent>
              </Card>
            ))}
          </div>
        )}

        <Pagination
          page={pagination.page}
          pages={pagination.pages}
          total={pagination.total}
          label="مستخدم"
          onChange={(newPage) => {
            setPage(newPage);
            loadUsers(filter, searchQuery, newPage);
          }}
        />
      </div>

      <Modal isOpen={showCreate} onClose={() => setShowCreate(false)} title="إنشاء مستخدم جديد" size="lg">
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium mb-1.5">الاسم</label>
              <Input
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="اسم الموظف"
              />
            </div>
            <Select
              label="الدور"
              options={STAFF_ROLES.map((r) => ({ value: r.value, label: r.label }))}
              value={form.role}
              onChange={(e) => setForm({ ...form, role: e.target.value })}
            />
            <div>
              <label className="block text-sm font-medium mb-1.5">البريد الإلكتروني (اسم الدخول)</label>
              <Input
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                placeholder="name@hospital.com"
                dir="ltr"
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1.5">رقم الهاتف (اختياري)</label>
              <Input
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                dir="ltr"
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1.5">كلمة المرور</label>
              <Input
                type="password"
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                placeholder="6 أحرف على الأقل"
              />
            </div>
          </div>

          <div className="rounded-lg bg-muted/50 p-3 text-xs text-muted-foreground space-y-1">
            <p>يُنشأ مع الحساب سجل موظف، فيعمل «موظفي» (الحضور والإجازات) من أول يوم.</p>
            {isDoctorRole && (
              <p className="text-amber-600 dark:text-amber-400">
                حساب الطبيب يُنشأ بملف مبدئي وجدول فارغ — أكمل التخصص ومواعيد العمل من شاشة إدارة الأطباء.
              </p>
            )}
          </div>

          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setShowCreate(false)} disabled={creating}>
              إلغاء
            </Button>
            <Button onClick={createUser} disabled={creating}>
              {creating ? 'جارٍ الإنشاء...' : 'إنشاء الحساب'}
            </Button>
          </div>
        </div>
      </Modal>
    </DashboardLayout>
  );
}
