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
import { insuranceApi } from '@/lib/api';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';
import { useAppSelector } from '@/hooks/redux';
import toast from 'react-hot-toast';
import { Building2, PlusCircle, Search, ShieldCheck, ShieldOff, BarChart3 } from 'lucide-react';

interface CompanyRow {
  _id: string;
  name: string;
  licenseNumber?: string;
  contactName: string;
  email: string;
  phone: string;
  address?: string;
  notes?: string;
  isActive: boolean;
}

/* GET /insurance/companies/:id/stats answers { data: { company, stats } } */
interface CompanyStats {
  activePlans: number;
  activePolicies: number;
  submittedClaims: number;
  totalClaimedAmount: number;
}

/* POST/PUT /insurance/companies accept name, licenseNumber, contactName,
   phone, email, address and notes. `code` has no home in that contract, so it
   is not offered as a field. */
const emptyForm = { name: '', licenseNumber: '', contactPerson: '', email: '', phone: '', address: '', notes: '' };

export default function InsuranceCompanyManager() {
  const user = useAppSelector((s) => s.auth.user);
  const canManage = hasPermission(user?.permissions, PERMISSIONS.INSURANCE_MANAGE_COMPANIES);

  const [rows, setRows] = useState<CompanyRow[]>([]);
  const [pageState, setPageState] = useState<PaginationState>({ page: 1, pages: 1, total: 0 });
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<CompanyRow | null>(null);
  const [form, setForm] = useState(emptyForm);

  const [statsCompany, setStatsCompany] = useState<CompanyRow | null>(null);
  const [statsData, setStatsData] = useState<CompanyStats | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await insuranceApi.listCompanies({ search: search || undefined, page: pageState.page, limit: 10 });
      const d = res.data as { data?: CompanyRow[]; pagination?: PaginationState };
      setRows(d.data || []);
      if (d.pagination) setPageState(d.pagination);
    } catch {
      toast.error('تعذر تحميل شركات التأمين');
    } finally {
      setLoading(false);
    }
  }, [search, pageState.page]);

  useEffect(() => { void load(); }, [load]);

  const openCreate = () => { setEditing(null); setForm(emptyForm); setFormOpen(true); };
  const openEdit = (c: CompanyRow) => {
    setEditing(c);
    setForm({ name: c.name, licenseNumber: c.licenseNumber || '', contactPerson: c.contactName, email: c.email || '', phone: c.phone || '', address: c.address || '', notes: c.notes || '' });
    setFormOpen(true);
  };

  const submitForm = async () => {
    if (!form.name.trim()) return toast.error('اسم الشركة مطلوب');
    const payload = {
      name: form.name.trim(),
      licenseNumber: form.licenseNumber.trim() || undefined,
      contactName: form.contactPerson.trim() || undefined,
      phone: form.phone.trim() || undefined,
      email: form.email.trim() || undefined,
      address: form.address.trim() || undefined,
      notes: form.notes.trim() || undefined,
    };
    try {
      if (editing) {
        await insuranceApi.updateCompany(editing._id, payload);
        toast.success('تم تحديث الشركة');
      } else {
        await insuranceApi.createCompany(payload);
        toast.success('تم إنشاء الشركة');
      }
      setFormOpen(false);
      setForm(emptyForm);
      setEditing(null);
      void load();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(msg || 'فشل حفظ الشركة');
    }
  };

  const toggleActive = async (c: CompanyRow) => {
    try {
      await insuranceApi.toggleCompanyActive(c._id, !c.isActive);
      toast.success(c.isActive ? 'تم تعطيل الشركة' : 'تم تنشيط الشركة');
      void load();
    } catch {
      toast.error('تعذر تغيير حالة الشركة');
    }
  };

  const openStats = async (c: CompanyRow) => {
    setStatsCompany(c);
    setStatsData(null);
    try {
      const res = await insuranceApi.getCompanyStats(c._id);
      setStatsData((res.data as { data: { stats: CompanyStats } }).data.stats);
    } catch {
      toast.error('تعذر تحميل إحصائيات الشركة');
    }
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <CardTitle className="flex items-center gap-2 text-lg"><Building2 className="h-5 w-5 text-primary" /> شركات التأمين</CardTitle>
          {canManage && (
            <Button onClick={openCreate} size="sm"><PlusCircle className="h-4 w-4 ml-1" /> شركة جديدة</Button>
          )}
        </CardHeader>
        <CardContent>
          <div className="flex flex-col sm:flex-row gap-3 mb-4">
            <div className="relative flex-1">
              <Search className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input placeholder="بحث بالاسم..." value={search} onChange={(e) => { setSearch(e.target.value); setPageState((p) => ({ ...p, page: 1 })); }} className="pr-9" />
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-right text-muted-foreground border-b">
                  <th className="py-2 px-3">رقم الترخيص</th>
                  <th className="py-2 px-3">اسم الشركة</th>
                  <th className="py-2 px-3">جهة الاتصال</th>
                  <th className="py-2 px-3">البريد / الهاتف</th>
                  <th className="py-2 px-3">الحالة</th>
                  <th className="py-2 px-3">إجراءات</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={6} className="py-8 text-center text-muted-foreground">جارٍ التحميل...</td></tr>
                ) : rows.length === 0 ? (
                  <tr><td colSpan={6} className="py-8 text-center text-muted-foreground">لا توجد شركات تأمين</td></tr>
                ) : rows.map((row) => (
                  <tr key={row._id} className="border-b last:border-0 hover:bg-muted/40">
                    <td className="py-2 px-3 font-mono text-xs">{row.licenseNumber || '-'}</td>
                    <td className="py-2 px-3 font-medium">{row.name}</td>
                    <td className="py-2 px-3">{row.contactName || '-'}</td>
                    <td className="py-2 px-3 text-xs">{row.email}{row.phone ? <span className="block">{row.phone}</span> : null}</td>
                    <td className="py-2 px-3"><Badge variant={row.isActive ? 'default' : 'destructive'}>{row.isActive ? 'نشط' : 'معطل'}</Badge></td>
                    <td className="py-2 px-3"><RowActions>
                        {canManage && <Button variant="outline" size="sm" onClick={() => openEdit(row)}>تعديل</Button>}
                        {canManage && (
                          <Button variant={row.isActive ? 'destructive' : 'outline'} size="sm" onClick={() => void toggleActive(row)}>
                            {row.isActive ? <ShieldOff className="h-3.5 w-3.5 ml-1" /> : <ShieldCheck className="h-3.5 w-3.5 ml-1" />}
                            {row.isActive ? 'تعطيل' : 'تنشيط'}
                          </Button>
                        )}
                        <Button variant="outline" size="sm" onClick={() => void openStats(row)}><BarChart3 className="h-3.5 w-3.5 ml-1" /> إحصائيات</Button>
                      </RowActions>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination {...pageState} onChange={(page) => setPageState((p) => ({ ...p, page }))} />
        </CardContent>
      </Card>

      <Modal isOpen={formOpen} onClose={() => setFormOpen(false)} title={editing ? 'تعديل الشركة' : 'إضافة شركة جديدة'}>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Input label="اسم الشركة *" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <Input label="رقم الترخيص" value={form.licenseNumber} onChange={(e) => setForm({ ...form, licenseNumber: e.target.value })} />
          <Input label="جهة الاتصال" value={form.contactPerson} onChange={(e) => setForm({ ...form, contactPerson: e.target.value })} />
          <Input label="البريد الإلكتروني" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          <Input label="الهاتف" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          <Input label="العنوان" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
          <Input label="ملاحظات" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
        </div>
        <div className="flex justify-end gap-2 mt-4">
          <Button variant="outline" onClick={() => setFormOpen(false)}>إلغاء</Button>
          <Button onClick={() => void submitForm()}>حفظ</Button>
        </div>
      </Modal>

      <Modal isOpen={!!statsCompany} onClose={() => setStatsCompany(null)} title={`إحصائيات - ${statsCompany?.name ?? ''}`}>
        {statsData ? (
          <div className="grid grid-cols-2 gap-4 text-sm">
            <div className="rounded-lg border p-3 text-center"><p className="text-muted-foreground">الخطط النشطة</p><p className="text-xl font-bold">{statsData.activePlans}</p></div>
            <div className="rounded-lg border p-3 text-center"><p className="text-muted-foreground">البوليصات النشطة</p><p className="text-xl font-bold">{statsData.activePolicies}</p></div>
            <div className="rounded-lg border p-3 text-center"><p className="text-muted-foreground">المطالبات المرسلة</p><p className="text-xl font-bold">{statsData.submittedClaims}</p></div>
            <div className="rounded-lg border p-3 text-center"><p className="text-muted-foreground">إجمالي المطالَب به</p><p className="text-xl font-bold">{Number(statsData.totalClaimedAmount ?? 0).toLocaleString(NUMBER_LOCALE)}</p></div>
          </div>
        ) : (
          <p className="text-center text-muted-foreground py-4">جارٍ التحميل...</p>
        )}
      </Modal>
    </div>
  );
}
