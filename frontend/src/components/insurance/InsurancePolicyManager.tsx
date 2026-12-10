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
import { insuranceApi, patientsAdminApi } from '@/lib/api';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';
import { useAppSelector } from '@/hooks/redux';
import toast from 'react-hot-toast';
import { CreditCard, PlusCircle, Search } from 'lucide-react';

interface PolicyRow {
  _id: string;
  policyNumber: string;
  patient?: { _id: string; user?: { name?: string } };
  insurer?: { _id: string; name?: string };
  plan?: { _id: string; name?: string };
  effectiveFrom?: string;
  effectiveTo?: string;
  memberNumber?: string;
  holderName?: string;
  relationship?: string;
  coveragePercent?: number;
  copay?: number;
  status: string;
}

interface SelectOption { _id: string; name: string; value: string; label: string; }

/* POST/PUT /insurance/policies take patient, insurer, plan, memberNumber,
   policyNumber, holderName, holderNationalId, relationship, effectiveFrom,
   effectiveTo, coveragePercent, copay, priority and notes. Status is not part
   of that contract, so the form does not offer it. */
const emptyForm = {
  patientId: '', patientSearch: '', insurerId: '', planId: '',
  policyNumber: '', memberNumber: '', holderName: '', relationship: 'self',
  effectiveFrom: '', effectiveTo: '', coveragePercent: '80', copay: '',
};

const statusBadge = (s: string) => {
  if (s === 'active') return <Badge variant="default">نشط</Badge>;
  if (s === 'expired') return <Badge variant="destructive">منتهي</Badge>;
  if (s === 'cancelled') return <Badge variant="destructive">ملغي</Badge>;
  return <Badge variant="secondary">{s}</Badge>;
};

export default function InsurancePolicyManager() {
  const user = useAppSelector((s) => s.auth.user);
  const canManage = hasPermission(user?.permissions, PERMISSIONS.INSURANCE_MANAGE_POLICIES);

  const [rows, setRows] = useState<PolicyRow[]>([]);
  const [pageState, setPageState] = useState<PaginationState>({ page: 1, pages: 1, total: 0 });
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<PolicyRow | null>(null);
  const [form, setForm] = useState(emptyForm);

  const [companyOptions, setCompanyOptions] = useState<SelectOption[]>([]);
  const [planOptions, setPlanOptions] = useState<SelectOption[]>([]);
  const [patientResults, setPatientResults] = useState<Array<{ value: string; label: string }>>([]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await insuranceApi.listPolicies({ search: search || undefined, status: statusFilter || undefined, page: pageState.page, limit: 10 });
      const d = res.data as { data?: PolicyRow[]; pagination?: PaginationState };
      setRows(d.data || []);
      if (d.pagination) setPageState(d.pagination);
    } catch {
      toast.error('تعذر تحميل البوليصات');
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, pageState.page]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    insuranceApi.listCompanies({ limit: 500 })
      .then((r) => { setCompanyOptions((r.data as { data?: SelectOption[] }).data?.map((c) => ({ _id: c._id, name: c.name, value: c._id, label: c.name })) || []); })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (form.insurerId) {
      /* the plans list filters on `insurer`, not `company` */
      insuranceApi.listPlans({ insurer: form.insurerId, limit: 500 })
        .then((r) => { setPlanOptions((r.data as { data?: SelectOption[] }).data?.map((p) => ({ _id: p._id, name: p.name, value: p._id, label: p.name })) || []); })
        .catch(() => undefined);
    } else {
      setPlanOptions([]);
    }
  }, [form.insurerId]);

  const searchPatients = async (q: string) => {
    if (q.length < 2) { setPatientResults([]); return; }
    try {
      const res = await patientsAdminApi.search(q, 1, 10);
      const d = res.data as { patients?: Array<{ _id: string; name: string }> };
      setPatientResults((d.patients || []).map((p) => ({ value: p._id, label: p.name })));
    } catch { setPatientResults([]); }
  };

  const openCreate = () => { setEditing(null); setForm(emptyForm); setFormOpen(true); };
  const openEdit = (p: PolicyRow) => {
    setEditing(p);
    setForm({
      patientId: p.patient?._id || '', patientSearch: p.patient?.user?.name || '',
      insurerId: p.insurer?._id || '', planId: p.plan?._id || '',
      policyNumber: p.policyNumber || '', memberNumber: p.memberNumber || '',
      holderName: p.holderName || '', relationship: p.relationship || 'self',
      effectiveFrom: p.effectiveFrom?.slice(0, 10) || '', effectiveTo: p.effectiveTo?.slice(0, 10) || '',
      coveragePercent: String(p.coveragePercent ?? ''), copay: String(p.copay ?? ''),
    });
    setFormOpen(true);
  };

  const submitForm = async () => {
    if (!form.patientId) return toast.error('يجب اختيار المريض');
    if (!form.insurerId) return toast.error('يجب اختيار شركة التأمين');
    if (!form.planId) return toast.error('يجب اختيار الخطة التأمينية');
    if (!form.memberNumber.trim()) return toast.error('رقم العضوية مطلوب');
    if (!form.holderName.trim()) return toast.error('اسم حامل البوليصة مطلوب');
    if (!form.effectiveFrom) return toast.error('تاريخ بداية السريان مطلوب');
    if (!form.effectiveTo) return toast.error('تاريخ انتهاء السريان مطلوب');
    const num = (v: string) => (v.trim() === '' ? undefined : Number(v));
    try {
      const payload = {
        patient: form.patientId,
        insurer: form.insurerId,
        plan: form.planId,
        memberNumber: form.memberNumber.trim(),
        policyNumber: form.policyNumber.trim() || undefined,
        holderName: form.holderName.trim(),
        relationship: form.relationship,
        effectiveFrom: form.effectiveFrom,
        effectiveTo: form.effectiveTo,
        coveragePercent: num(form.coveragePercent),
        copay: num(form.copay),
      };
      if (editing) {
        await insuranceApi.updatePolicy(editing._id, payload);
        toast.success('تم تحديث البوليصة');
      } else {
        await insuranceApi.createPolicy(payload);
        toast.success('تم إنشاء البوليصة');
      }
      setFormOpen(false);
      setForm(emptyForm);
      setEditing(null);
      void load();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(msg || 'فشل حفظ البوليصة');
    }
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <CardTitle className="flex items-center gap-2 text-lg"><CreditCard className="h-5 w-5 text-primary" /> بوليصات التأمين</CardTitle>
          {canManage && (
            <Button onClick={openCreate} size="sm"><PlusCircle className="h-4 w-4 ml-1" /> بوليصة جديدة</Button>
          )}
        </CardHeader>
        <CardContent>
          <div className="flex flex-col sm:flex-row gap-3 mb-4">
            <div className="relative flex-1">
              <Search className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input placeholder="بحث برقم البوليصة أو اسم المريض..." value={search} onChange={(e) => { setSearch(e.target.value); setPageState((p) => ({ ...p, page: 1 })); }} className="pr-9" />
            </div>
            <Select value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPageState((p) => ({ ...p, page: 1 })); }} options={[{ value: '', label: 'جميع الحالات' }, { value: 'active', label: 'نشط' }, { value: 'expired', label: 'منتهي' }, { value: 'cancelled', label: 'ملغي' }]} className="w-full sm:w-48" />
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-right text-muted-foreground border-b">
                  <th className="py-2 px-3">رقم البوليصة</th>
                  <th className="py-2 px-3">المريض</th>
                  <th className="py-2 px-3">الشركة</th>
                  <th className="py-2 px-3">الخطة</th>
                  <th className="py-2 px-3">تاريخ البداية</th>
                  <th className="py-2 px-3">تاريخ النهاية</th>
                  <th className="py-2 px-3">الحالة</th>
                  <th className="py-2 px-3">إجراءات</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={8} className="py-8 text-center text-muted-foreground">جارٍ التحميل...</td></tr>
                ) : rows.length === 0 ? (
                  <tr><td colSpan={8} className="py-8 text-center text-muted-foreground">لا توجد بوليصات</td></tr>
                ) : rows.map((row) => (
                  <tr key={row._id} className="border-b last:border-0 hover:bg-muted/40">
                    <td className="py-2 px-3 font-mono text-xs">{row.policyNumber}</td>
                    <td className="py-2 px-3">{row.patient?.user?.name || '-'}</td>
                    <td className="py-2 px-3">{row.insurer?.name || '-'}</td>
                    <td className="py-2 px-3">{row.plan?.name || '-'}</td>
                    <td className="py-2 px-3 text-xs">{row.effectiveFrom?.slice(0, 10) || '-'}</td>
                    <td className="py-2 px-3 text-xs">{row.effectiveTo?.slice(0, 10) || '-'}</td>
                    <td className="py-2 px-3">{statusBadge(row.status)}</td>
                    <td className="py-2 px-3"><RowActions>
                      {canManage && <Button variant="outline" size="sm" onClick={() => openEdit(row)}>تعديل</Button>}
                    </RowActions></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination {...pageState} onChange={(page) => setPageState((p) => ({ ...p, page }))} />
        </CardContent>
      </Card>

      <Modal isOpen={formOpen} onClose={() => setFormOpen(false)} title={editing ? 'تعديل البوليصة' : 'إضافة بوليصة جديدة'}>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="sm:col-span-2 relative">
            <Input label="بحث المريض *" value={form.patientSearch} onChange={(e) => { setForm({ ...form, patientSearch: e.target.value, patientId: '' }); void searchPatients(e.target.value); }} />
            {patientResults.length > 0 && !form.patientId && (
              <div className="absolute z-50 top-full mt-1 w-full bg-background border rounded-lg shadow-lg max-h-40 overflow-y-auto">
                {patientResults.map((p) => (
                  <button key={p.value} className="w-full text-right px-3 py-2 text-sm hover:bg-muted" onClick={() => { setForm((f) => ({ ...f, patientId: p.value, patientSearch: p.label, holderName: f.holderName || p.label })); setPatientResults([]); }}>{p.label}</button>
                ))}
              </div>
            )}
          </div>
          <Select label="شركة التأمين *" value={form.insurerId} onChange={(e) => setForm({ ...form, insurerId: e.target.value, planId: '' })} options={[{ value: '', label: 'اختر الشركة...' }, ...companyOptions]} />
          <Select label="الخطة التأمينية *" value={form.planId} onChange={(e) => setForm({ ...form, planId: e.target.value })} options={[{ value: '', label: 'اختر الخطة...' }, ...planOptions]} />
          <Input label="رقم العضوية *" value={form.memberNumber} onChange={(e) => setForm({ ...form, memberNumber: e.target.value })} />
          <Input label="رقم البوليصة" value={form.policyNumber} onChange={(e) => setForm({ ...form, policyNumber: e.target.value })} />
          <Input label="اسم حامل البوليصة *" value={form.holderName} onChange={(e) => setForm({ ...form, holderName: e.target.value })} />
          <Select label="صلة القرابة" value={form.relationship} onChange={(e) => setForm({ ...form, relationship: e.target.value })} options={[{ value: 'self', label: 'نفسه' }, { value: 'spouse', label: 'زوج/زوجة' }, { value: 'child', label: 'ابن/ابنة' }, { value: 'parent', label: 'والد/والدة' }, { value: 'other', label: 'أخرى' }]} />
          <Input label="بداية السريان *" type="date" value={form.effectiveFrom} onChange={(e) => setForm({ ...form, effectiveFrom: e.target.value })} />
          <Input label="انتهاء السريان *" type="date" value={form.effectiveTo} onChange={(e) => setForm({ ...form, effectiveTo: e.target.value })} />
          <Input label="نسبة التغطية %" type="number" value={form.coveragePercent} onChange={(e) => setForm({ ...form, coveragePercent: e.target.value })} />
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
