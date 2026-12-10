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
import { FileCheck, PlusCircle, Search, ShieldCheck, ShieldOff } from 'lucide-react';

interface PlanRow {
  _id: string;
  name: string;
  code: string;
  insurer: { _id: string; name: string };
  planType: string;
  coveragePercent: number;
  annualLimit?: number;
  visitLimit?: number;
  deductible?: number;
  copay?: number;
  isActive: boolean;
}

interface CompanyOption {
  _id: string;
  name: string;
  value: string;
  label: string;
}

/* POST/PUT /insurance/plans take insurer, name, code, planType,
   coveragePercent, annualLimit, visitLimit, deductible, copay, notes. */
const emptyForm = { name: '', code: '', insurerId: '', planType: 'basic', coveragePercent: '80', annualLimit: '', visitLimit: '', deductible: '', copay: '' };

export default function InsurancePlanManager() {
  const user = useAppSelector((s) => s.auth.user);
  const canManage = hasPermission(user?.permissions, PERMISSIONS.INSURANCE_MANAGE_PLANS);

  const [rows, setRows] = useState<PlanRow[]>([]);
  const [pageState, setPageState] = useState<PaginationState>({ page: 1, pages: 1, total: 0 });
  const [search, setSearch] = useState('');
  const [companyFilter, setCompanyFilter] = useState('');
  const [companyOptions, setCompanyOptions] = useState<CompanyOption[]>([]);
  const [loading, setLoading] = useState(true);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<PlanRow | null>(null);
  const [form, setForm] = useState(emptyForm);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await insuranceApi.listPlans({ search: search || undefined, company: companyFilter || undefined, page: pageState.page, limit: 10 });
      const d = res.data as { data?: PlanRow[]; pagination?: PaginationState };
      setRows(d.data || []);
      if (d.pagination) setPageState(d.pagination);
    } catch {
      toast.error('تعذر تحميل الخطط التأمينية');
    } finally {
      setLoading(false);
    }
  }, [search, companyFilter, pageState.page]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    insuranceApi.listCompanies({ limit: 500 })
      .then((r) => {
        const d = r.data as { data?: CompanyOption[] };
        setCompanyOptions((d.data || []).map((c) => ({ _id: c._id, name: c.name, value: c._id, label: c.name })));
      })
      .catch(() => undefined);
  }, []);

  const openCreate = () => { setEditing(null); setForm(emptyForm); setFormOpen(true); };
  const openEdit = (p: PlanRow) => {
    setEditing(p);
    setForm({ name: p.name, code: p.code, insurerId: p.insurer?._id || '', planType: p.planType, coveragePercent: String(p.coveragePercent), annualLimit: String(p.annualLimit ?? ''), visitLimit: String(p.visitLimit ?? ''), deductible: String(p.deductible ?? ''), copay: String(p.copay ?? '') });
    setFormOpen(true);
  };

  const submitForm = async () => {
    if (!form.name.trim()) return toast.error('اسم الخطة مطلوب');
    if (!form.code.trim()) return toast.error('رمز الخطة مطلوب');
    if (!form.insurerId) return toast.error('يجب اختيار شركة التأمين');
    const num = (v: string) => (v.trim() === '' ? undefined : Number(v));
    const payload = {
      insurer: form.insurerId,
      name: form.name.trim(),
      code: form.code.trim(),
      planType: form.planType,
      coveragePercent: num(form.coveragePercent),
      annualLimit: num(form.annualLimit),
      visitLimit: num(form.visitLimit),
      deductible: num(form.deductible),
      copay: num(form.copay),
    };
    try {
      if (editing) {
        await insuranceApi.updatePlan(editing._id, payload);
        toast.success('تم تحديث الخطة');
      } else {
        await insuranceApi.createPlan(payload);
        toast.success('تم إنشاء الخطة');
      }
      setFormOpen(false);
      setForm(emptyForm);
      setEditing(null);
      void load();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(msg || 'فشل حفظ الخطة');
    }
  };

  const toggleActive = async (p: PlanRow) => {
    try {
      await insuranceApi.togglePlanActive(p._id, !p.isActive);
      toast.success(p.isActive ? 'تم تعطيل الخطة' : 'تم تنشيط الخطة');
      void load();
    } catch {
      toast.error('تعذر تغيير حالة الخطة');
    }
  };

  const coverageLabel = (type: string) => type === 'percentage' ? 'نسبة' : type === 'fixed' ? 'مبلغ ثابت' : type;

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <CardTitle className="flex items-center gap-2 text-lg"><FileCheck className="h-5 w-5 text-primary" /> الخطط التأمينية</CardTitle>
          {canManage && (
            <Button onClick={openCreate} size="sm"><PlusCircle className="h-4 w-4 ml-1" /> خطة جديدة</Button>
          )}
        </CardHeader>
        <CardContent>
          <div className="flex flex-col sm:flex-row gap-3 mb-4">
            <div className="relative flex-1">
              <Search className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input placeholder="بحث بالاسم أو الكود..." value={search} onChange={(e) => { setSearch(e.target.value); setPageState((p) => ({ ...p, page: 1 })); }} className="pr-9" />
            </div>
            <Select value={companyFilter} onChange={(e) => { setCompanyFilter(e.target.value); setPageState((p) => ({ ...p, page: 1 })); }} options={[{ value: '', label: 'جميع الشركات' }, ...companyOptions]} className="w-full sm:w-56" />
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-right text-muted-foreground border-b">
                  <th className="py-2 px-3">الكود</th>
                  <th className="py-2 px-3">اسم الخطة</th>
                  <th className="py-2 px-3">الشركة</th>
                  <th className="py-2 px-3">نوع التغطية</th>
                  <th className="py-2 px-3">نسبة التغطية</th>
                  <th className="py-2 px-3">الحد الأقصى</th>
                  <th className="py-2 px-3">الحالة</th>
                  <th className="py-2 px-3">إجراءات</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={8} className="py-8 text-center text-muted-foreground">جارٍ التحميل...</td></tr>
                ) : rows.length === 0 ? (
                  <tr><td colSpan={8} className="py-8 text-center text-muted-foreground">لا توجد خطط تأمينية</td></tr>
                ) : rows.map((row) => (
                  <tr key={row._id} className="border-b last:border-0 hover:bg-muted/40">
                    <td className="py-2 px-3 font-mono text-xs">{row.code}</td>
                    <td className="py-2 px-3 font-medium">{row.name}</td>
                    <td className="py-2 px-3">{row.insurer?.name || '-'}</td>
                    <td className="py-2 px-3"><Badge variant="secondary">{coverageLabel(row.planType)}</Badge></td>
                    <td className="py-2 px-3">{row.coveragePercent}%</td>
                    <td className="py-2 px-3">{(row.annualLimit ?? 0).toLocaleString(NUMBER_LOCALE)}</td>
                    <td className="py-2 px-3"><Badge variant={row.isActive ? 'default' : 'destructive'}>{row.isActive ? 'نشط' : 'معطل'}</Badge></td>
                    <td className="py-2 px-3"><RowActions>
                        {canManage && <Button variant="outline" size="sm" onClick={() => openEdit(row)}>تعديل</Button>}
                        {canManage && (
                          <Button variant={row.isActive ? 'destructive' : 'outline'} size="sm" onClick={() => void toggleActive(row)}>
                            {row.isActive ? <ShieldOff className="h-3.5 w-3.5 ml-1" /> : <ShieldCheck className="h-3.5 w-3.5 ml-1" />}
                            {row.isActive ? 'تعطيل' : 'تنشيط'}
                          </Button>
                        )}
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

      <Modal isOpen={formOpen} onClose={() => setFormOpen(false)} title={editing ? 'تعديل الخطة' : 'إضافة خطة جديدة'}>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Input label="اسم الخطة *" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <Input label="الكود *" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} />
          <Select label="شركة التأمين *" value={form.insurerId} onChange={(e) => setForm({ ...form, insurerId: e.target.value })} options={[{ value: '', label: 'اختر الشركة...' }, ...companyOptions]} />
          <Select label="نوع الخطة" value={form.planType} onChange={(e) => setForm({ ...form, planType: e.target.value })} options={[{ value: 'basic', label: 'أساسية' }, { value: 'standard', label: 'قياسية' }, { value: 'premium', label: 'مميزة' }, { value: 'corporate', label: 'شركات' }]} />
          <Input label="نسبة التغطية %" type="number" value={form.coveragePercent} onChange={(e) => setForm({ ...form, coveragePercent: e.target.value })} />
          <Input label="الحد السنوي" type="number" value={form.annualLimit} onChange={(e) => setForm({ ...form, annualLimit: e.target.value })} />
          <Input label="حد الزيارات" type="number" value={form.visitLimit} onChange={(e) => setForm({ ...form, visitLimit: e.target.value })} />
          <Input label="المبلغ المدفوع مسبقاً" type="number" value={form.deductible} onChange={(e) => setForm({ ...form, deductible: e.target.value })} />
          <Input label="المساهمة" type="number" value={form.copay} onChange={(e) => setForm({ ...form, copay: e.target.value })} />
        </div>
        <div className="flex justify-end gap-2 mt-4">
          <Button variant="outline" onClick={() => setFormOpen(false)}>إلغاء</Button>
          <Button onClick={() => void submitForm()}>حفظ</Button>
        </div>
      </Modal>
    </div>
  );
}
