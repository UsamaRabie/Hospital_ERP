'use client';
import RowActions from '@/components/shared/RowActions';
import { DATE_LOCALE } from '@/lib/format';

import { useCallback, useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Modal } from '@/components/ui/modal';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import Pagination, { PaginationState } from '@/components/shared/Pagination';
import { hrApi, hrPhase15Api } from '@/lib/api';
import { hasAnyPermission, hasPermission, PERMISSIONS } from '@/lib/permissions';
import { useAppSelector } from '@/hooks/redux';
import toast from 'react-hot-toast';
import { Briefcase, FileSignature, PlusCircle, Search, ShieldCheck, ShieldOff } from 'lucide-react';

interface EmployeeRow {
  _id: string;
  employeeCode: string;
  name: string;
  employmentStatus: string;
  user?: { name?: string; email?: string } | null;
  jobPosition?: { code?: string; name?: string } | null;
  department?: { name?: string } | null;
  branch?: { name?: string } | null;
}

interface ContractRow {
  _id: string;
  contractNumber: string;
  contractType: string;
  status: string;
  startDate: string;
  endDate?: string | null;
  baseSalary?: number | null;
  canSeeMoney?: boolean;
  employee?: { name?: string; employeeCode?: string };
}

const statusLabels: Record<string, string> = {
  active: 'نشط',
  on_leave: 'في إجازة',
  suspended: 'موقوف',
  terminated: 'منتهي',
};

const contractTypeLabels: Record<string, string> = {
  permanent: 'دائم',
  temporary: 'مؤقت',
  probation: 'تجريبي',
  part_time: 'دوام جزئي',
  contract: 'عقد عمل',
};

const emptyForm = { name: '', email: '', phone: '', joiningDate: '', position: '', department: '', branch: '' };

export default function EmployeesManager({ canSeeMoney = false }: { canSeeMoney?: boolean }) {
  const user = useAppSelector((s) => s.auth.user);
  const canCreate = hasPermission(user?.permissions, PERMISSIONS.HR_EMPLOYEES_CREATE);
  const canUpdate = hasPermission(user?.permissions, PERMISSIONS.HR_EMPLOYEES_UPDATE);
  const canStatus = hasPermission(user?.permissions, PERMISSIONS.HR_EMPLOYEES_STATUS);
  const canContractsManage = hasAnyPermission(user?.permissions, [PERMISSIONS.HR_CONTRACTS_MANAGE]);
  const canAmend = hasPermission(user?.permissions, PERMISSIONS.HR_CONTRACTS_AMEND);
  const canPositions = hasPermission(user?.permissions, PERMISSIONS.HR_POSITIONS_MANAGE);

  const [rows, setRows] = useState<EmployeeRow[]>([]);
  const [pageState, setPageState] = useState<PaginationState>({ page: 1, pages: 1, total: 0 });
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);

  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);

  const [positions, setPositions] = useState<Array<{ _id: string; code: string; name: string; active?: boolean }>>([]);

  const [contractsFor, setContractsFor] = useState<EmployeeRow | null>(null);
  const [contracts, setContracts] = useState<ContractRow[]>([]);
  const [contractForm, setContractForm] = useState({ contractNumber: '', contractType: 'permanent', startDate: '', endDate: '', baseSalary: '' });
  const [amendFor, setAmendFor] = useState<ContractRow | null>(null);
  const [amendForm, setAmendForm] = useState({ type: 'renewal', newEndDate: '', newBaseSalary: '', reason: 'تعديل العقد' });
  const amendTypeLabels: Record<string, string> = {
    renewal: 'تجديد / تمديد',
    adjustment: 'تعديل',
    promotion: 'ترقية / ترفيع',
    transfer: 'نقل',
  };

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await hrApi.employees({ search: search || undefined, status: statusFilter || undefined, page: pageState.page, limit: 10 });
      const d = res.data as { employees?: EmployeeRow[]; pagination?: PaginationState };
      setRows(d.employees || []);
      if (d.pagination) setPageState(d.pagination);
    } catch {
      toast.error('تعذر تحميل قائمة الموظفين');
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search, statusFilter, pageState.page]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    hrApi.positions()
      .then((r) => {
        /* /hr/positions answers { positions: { items, pagination } } */
        const payload = (r.data as { positions?: { items?: Array<{ _id: string; code: string; name: string }> } }).positions;
        setPositions(Array.isArray(payload) ? payload : payload?.items || []);
      })
      .catch(() => undefined);
  }, []);

  const openContracts = async (emp: EmployeeRow) => {
    setContractsFor(emp);
    try {
      const res = await hrApi.contracts({ employeeId: emp._id, limit: 50 });
      setContracts(((res.data as { contracts?: ContractRow[] }).contracts) || []);
    } catch {
      toast.error('تعذر تحميل العقود');
    }
  };

  const submitCreate = async () => {
    if (!form.name.trim() || !form.email.trim()) return toast.error('الاسم والبريد الإلكتروني مطلوبان');
    try {
      await hrApi.createEmployee({
        ...form,
        position: form.position || undefined,
        department: form.department || undefined,
        branch: form.branch || undefined,
      });
      toast.success('تم تعيين الموظف');
      setCreateOpen(false);
      setForm(emptyForm);
      void load();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(msg || 'فشل التعيين');
    }
  };

  const toggleStatus = async (row: EmployeeRow) => {
    const next = row.employmentStatus === 'active' ? 'suspended' : 'active';
    try {
      await hrApi.setEmployeeStatus(row._id, next);
      toast.success(next === 'active' ? 'تم تنشيط الحساب' : 'تم إيقاف الحساب');
      void load();
    } catch {
      toast.error('تعذر تغيير حالة الموظف');
    }
  };

  const submitContract = async () => {
    if (!contractsFor || !contractForm.contractNumber.trim() || !contractForm.startDate) {
      return toast.error('رقم العقد وتاريخ البداية مطلوبان');
    }
    try {
      await hrApi.createContract({
        employee: contractsFor._id,
        contractNumber: contractForm.contractNumber.trim(),
        contractType: contractForm.contractType,
        startDate: contractForm.startDate,
        endDate: contractForm.endDate || undefined,
        baseSalary: contractForm.baseSalary ? Number(contractForm.baseSalary) : undefined,
      });
      toast.success('تم إنشاء العقد');
      setContractForm({ contractNumber: '', contractType: 'permanent', startDate: '', endDate: '', baseSalary: '' });
      void openContracts(contractsFor);
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(msg || 'فشل إنشاء العقد');
    }
  };

  const activateContract = async (id: string) => {
    try {
      await hrApi.activateContract(id);
      toast.success('تم تفعيل العقد');
      if (contractsFor) void openContracts(contractsFor);
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(msg || 'تعذر تفعيل العقد');
    }
  };

  const openAmend = (c: ContractRow) => {
    setAmendForm({ type: 'renewal', newEndDate: c.endDate || '', newBaseSalary: c.baseSalary != null ? String(c.baseSalary) : '', reason: 'تعديل العقد' });
    setAmendFor(c);
  };

  const submitAmend = async () => {
    if (!amendFor) return;
    if (amendForm.type === 'renewal' && !amendForm.newEndDate) {
      return toast.error('تاريخ النهاية الجديد مطلوب للتجديد');
    }
    try {
      const payload = {
        newEndDate: amendForm.newEndDate || undefined,
        newBaseSalary: amendForm.newBaseSalary ? Number(amendForm.newBaseSalary) : undefined,
        reason: amendForm.reason || 'تعديل العقد',
      };
      if (amendForm.type === 'renewal') {
        await hrPhase15Api.renewContract(amendFor._id, {
          newEndDate: amendForm.newEndDate,
          newBaseSalary: payload.newBaseSalary,
          reason: payload.reason,
        });
      } else {
        await hrPhase15Api.amendContract(amendFor._id, { ...payload, type: amendForm.type });
      }
      toast.success('تم تعديل العقد');
      setAmendFor(null);
      if (contractsFor) void openContracts(contractsFor);
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(msg || 'تعذر تعديل العقد');
    }
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <CardTitle className="flex items-center gap-2 text-lg"><Briefcase className="h-5 w-5 text-primary" /> سجل الموظفين</CardTitle>
          {canCreate && (
            <Button onClick={() => setCreateOpen(true)} size="sm"><PlusCircle className="h-4 w-4 ml-1" /> تعيين موظف</Button>
          )}
        </CardHeader>
        <CardContent>
          <div className="flex flex-col sm:flex-row gap-3 mb-4">
            <div className="relative flex-1">
              <Search className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="بحث برقم الموظف أو الاسم..."
                value={search}
                onChange={(e) => { setSearch(e.target.value); setPageState((p) => ({ ...p, page: 1 })); }}
                className="pr-9"
              />
            </div>
            <Select
              className="sm:w-48"
              value={statusFilter}
              onChange={(e) => { setStatusFilter(e.target.value); setPageState((p) => ({ ...p, page: 1 })); }}
              options={[
                { value: '', label: 'كل الحالات' },
                { value: 'active', label: 'نشط' },
                { value: 'on_leave', label: 'في إجازة' },
                { value: 'suspended', label: 'موقوف' },
                { value: 'terminated', label: 'منتهي' },
              ]}
            />
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-right text-muted-foreground border-b">
                  <th className="py-2 px-3">الرقم</th>
                  <th className="py-2 px-3">الاسم</th>
                  <th className="py-2 px-3">المسمى</th>
                  <th className="py-2 px-3">القسم / الفرع</th>
                  <th className="py-2 px-3">الحالة</th>
                  <th className="py-2 px-3">إجراءات</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={6} className="py-8 text-center text-muted-foreground">جارٍ التحميل...</td></tr>
                ) : rows.length === 0 ? (
                  <tr><td colSpan={6} className="py-8 text-center text-muted-foreground">لا يوجد موظفون</td></tr>
                ) : (
                  rows.map((row) => (
                    <tr key={row._id} className="border-b last:border-0 hover:bg-muted/40">
                      <td className="py-2 px-3 font-mono text-xs">{row.employeeCode}</td>
                      <td className="py-2 px-3">{row.name}{row.user?.email ? <span className="block text-xs text-muted-foreground">{row.user.email}</span> : null}</td>
                      <td className="py-2 px-3">{row.jobPosition?.name || '-'}</td>
                      <td className="py-2 px-3 text-xs">{[row.department?.name, row.branch?.name].filter(Boolean).join(' / ') || '-'}</td>
                      <td className="py-2 px-3">
                        <Badge variant={row.employmentStatus === 'active' ? 'default' : row.employmentStatus === 'on_leave' ? 'secondary' : 'destructive'}>
                          {statusLabels[row.employmentStatus] || row.employmentStatus}
                        </Badge>
                      </td>
                      <td className="py-2 px-3"><RowActions>
                          <Button variant="outline" size="sm" onClick={() => void openContracts(row)}>
                            <FileSignature className="h-3.5 w-3.5 ml-1" /> العقود
                          </Button>
                          {canStatus && (
                            <Button variant={row.employmentStatus === 'active' ? 'destructive' : 'outline'} size="sm" onClick={() => void toggleStatus(row)}>
                              {row.employmentStatus === 'active' ? <ShieldOff className="h-3.5 w-3.5 ml-1" /> : <ShieldCheck className="h-3.5 w-3.5 ml-1" />}
                              {row.employmentStatus === 'active' ? 'إيقاف' : 'تنشيط'}
                            </Button>
                          )}
                          {!canUpdate && !canStatus && canContractsManage && null}
                        </RowActions>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <Pagination {...pageState} onChange={(page) => setPageState((p) => ({ ...p, page }))} />
        </CardContent>
      </Card>

      {/* create employee */}
      <Modal isOpen={createOpen} onClose={() => setCreateOpen(false)} title="تعيين موظف جديد">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Input label="الاسم الكامل *" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <Input label="البريد الإلكتروني *" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          <Input label="الهاتف" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          <Input label="تاريخ المباشرة" type="date" value={form.joiningDate} onChange={(e) => setForm({ ...form, joiningDate: e.target.value })} />
          <Select
            label="المسمى الوظيفي"
            value={form.position}
            onChange={(e) => setForm({ ...form, position: e.target.value })}
            options={[{ value: '', label: '— بدون —' }, ...positions.map((p) => ({ value: p._id, label: p.name }))]}
          />
        </div>
        <div className="flex justify-end gap-2 mt-4">
          <Button variant="outline" onClick={() => setCreateOpen(false)}>إلغاء</Button>
          <Button onClick={() => void submitCreate()}>حفظ</Button>
        </div>
      </Modal>

      {/* contracts drawer */}
      <Modal isOpen={!!contractsFor} onClose={() => setContractsFor(null)} title={`العقود - ${contractsFor?.name ?? ''}`}>
        <div className="space-y-3 max-h-[60vh] overflow-y-auto">
          {contracts.length === 0 ? (
            <p className="text-sm text-muted-foreground py-4 text-center">لا توجد عقود بعد</p>
          ) : (
            contracts.map((c) => (
              <div key={c._id} className="rounded-lg border p-3 flex items-center justify-between gap-3">
                <div className="text-sm">
                  <span className="font-mono text-xs block">{c.contractNumber}</span>
                  <span>{contractTypeLabels[c.contractType] || c.contractType}</span>
                  <span className="text-xs text-muted-foreground block mt-0.5">
                    من {new Date(c.startDate).toLocaleDateString(DATE_LOCALE)}
                    {c.endDate ? ` إلى ${new Date(c.endDate).toLocaleDateString(DATE_LOCALE)}` : ' (مفتوح)'}
                    {canSeeMoney && typeof c.baseSalary === 'number' ? ` - الراتب: ${c.baseSalary}` : ''}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant={c.status === 'active' ? 'default' : c.status === 'expired' ? 'secondary' : 'outline'}>
                    {c.status === 'active' ? 'فعال' : c.status === 'draft' ? 'مسودة' : c.status === 'terminated' ? 'منتهٍ' : c.status}
                  </Badge>
                  {canContractsManage && c.status === 'draft' && (
                    <Button size="sm" onClick={() => void activateContract(c._id)}>تفعيل</Button>
                  )}
                  {canAmend && c.status === 'active' && (
                    <Button size="sm" variant="outline" onClick={() => openAmend(c)}>تعديل / تجديد</Button>
                  )}
                </div>
              </div>
            ))
          )}

          {canContractsManage && (
            <div className="rounded-lg border-dashed border-2 p-3 space-y-3">
              <p className="text-sm font-medium">إنشاء عقد جديد</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <Input label="رقم العقد *" value={contractForm.contractNumber} onChange={(e) => setContractForm({ ...contractForm, contractNumber: e.target.value })} />
                <Select
                  label="نوع العقد"
                  value={contractForm.contractType}
                  onChange={(e) => setContractForm({ ...contractForm, contractType: e.target.value })}
                  options={Object.entries(contractTypeLabels).map(([value, label]) => ({ value, label }))}
                />
                <Input label="تاريخ البداية *" type="date" value={contractForm.startDate} onChange={(e) => setContractForm({ ...contractForm, startDate: e.target.value })} />
                <Input label="تاريخ النهاية" type="date" value={contractForm.endDate} onChange={(e) => setContractForm({ ...contractForm, endDate: e.target.value })} />
                {canSeeMoney && (
                  <Input label="الراتب الأساسي" type="number" value={contractForm.baseSalary} onChange={(e) => setContractForm({ ...contractForm, baseSalary: e.target.value })} />
                )}
              </div>
              <Button size="sm" onClick={() => void submitContract()}>إضافة العقد</Button>
            </div>
          )}
        </div>
      </Modal>

      {/* amend / renew contract */}
      <Modal isOpen={!!amendFor} onClose={() => setAmendFor(null)} title={`تعديل / تجديد العقد - ${amendFor?.contractNumber ?? ''}`}>
        <div className="space-y-3">
          <Select
            label="نوع التعديل"
            value={amendForm.type}
            onChange={(e) => setAmendForm({ ...amendForm, type: e.target.value })}
            options={Object.entries(amendTypeLabels).map(([value, label]) => ({ value, label }))}
          />
          <Input label={amendForm.type === 'renewal' ? 'تاريخ النهاية الجديد *' : 'تاريخ النهاية الجديد'} type="date" value={amendForm.newEndDate} onChange={(e) => setAmendForm({ ...amendForm, newEndDate: e.target.value })} />
          {canSeeMoney && (
            <Input label="الراتب الأساسي الجديد" type="number" value={amendForm.newBaseSalary} onChange={(e) => setAmendForm({ ...amendForm, newBaseSalary: e.target.value })} />
          )}
          <Input label="السبب" value={amendForm.reason} onChange={(e) => setAmendForm({ ...amendForm, reason: e.target.value })} />
        </div>
        <div className="flex justify-end gap-2 mt-4">
          <Button variant="outline" onClick={() => setAmendFor(null)}>إلغاء</Button>
          <Button onClick={() => void submitAmend()}>حفظ</Button>
        </div>
      </Modal>

      {!canPositions && !canCreate && !canContractsManage && null}
    </div>
  );
}
