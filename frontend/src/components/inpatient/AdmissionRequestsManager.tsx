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
import { inpatientApi, patientsAdminApi } from '@/lib/api';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';
import { useAppSelector } from '@/hooks/redux';
import toast from 'react-hot-toast';
import { PlusCircle, ClipboardList, Search } from 'lucide-react';

interface RequestRow {
  _id: string;
  requestCode?: string;
  reason: string;
  status: string;
  priority?: string;
  admissionType?: string;
  patient?: { _id: string; name: string; mrn?: string };
  branch?: { _id: string; name: string } | string;
  createdAt?: string;
}

const statusMeta: Record<string, { label: string; variant: 'default' | 'destructive' | 'success' | 'outline' }> = {
  requested: { label: 'قيد الطلب', variant: 'outline' },
  approved: { label: 'معتمد', variant: 'success' },
  rejected: { label: 'مرفوض', variant: 'destructive' },
  cancelled: { label: 'ملغي', variant: 'outline' },
  converted: { label: 'تم التنويم', variant: 'default' },
};

export default function AdmissionRequestsManager() {
  const user = useAppSelector((s) => s.auth.user);
  const canRequest = hasPermission(user?.permissions, PERMISSIONS.INPATIENT_ADMISSION_REQUEST);
  const canApprove = hasPermission(user?.permissions, PERMISSIONS.INPATIENT_ADMISSION_APPROVE);
  const canManageBed = hasPermission(user?.permissions, PERMISSIONS.INPATIENT_BED_MANAGE);
  const canViewBeds = hasPermission(user?.permissions, PERMISSIONS.INPATIENT_BED_VIEW);

  const [rows, setRows] = useState<RequestRow[]>([]);
  const [status, setStatus] = useState('');
  const [pageState, setPageState] = useState<PaginationState>({ page: 1, pages: 1, total: 0 });
  const [loading, setLoading] = useState(true);

  const [createOpen, setCreateOpen] = useState(false);
  const [patientQuery, setPatientQuery] = useState('');
  const [patients, setPatients] = useState<Array<{ _id: string; name: string; mrn?: string }>>([]);
  const [form, setForm] = useState({
    patient: '', reason: '', admissionType: 'planned', priority: 'routine', requestedWard: '',
  });

  const [approveTarget, setApproveTarget] = useState<null | RequestRow>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await inpatientApi.requests({ status: status || undefined, page: pageState.page, limit: 10 });
      const d = res.data as { items?: RequestRow[]; pagination?: PaginationState };
      setRows(d.items || []);
      if (d.pagination) setPageState(d.pagination);
    } catch {
      toast.error('تعذر تحميل الطلبات');
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, pageState.page]);

  useEffect(() => { void load(); }, [load]);

  const searchPatients = useCallback(async (q: string) => {
    try {
      const res = await patientsAdminApi.search(q, 1, 8);
      setPatients(((res.data as { patients?: Array<{ _id: string; name: string; mrn?: string }> }).patients) || []);
    } catch {
      setPatients([]);
    }
  }, []);

  useEffect(() => {
    if (!createOpen) return;
    const t = setTimeout(() => void searchPatients(patientQuery), 300);
    return () => clearTimeout(t);
  }, [patientQuery, createOpen, searchPatients]);

  const submit = async () => {
    if (!form.patient) return toast.error('اختر المريض');
    if (form.reason.trim().length < 3) return toast.error('سبب التنويم مطلوب');
    try {
      await inpatientApi.createRequest({
        patient: form.patient,
        reason: form.reason,
        admissionType: form.admissionType || undefined,
        priority: form.priority || undefined,
        requestedWard: form.requestedWard || undefined,
      });
      toast.success('تم إنشاء طلب التنويم');
      setCreateOpen(false);
      setForm({ patient: '', reason: '', admissionType: 'planned', priority: 'routine', requestedWard: '' });
      void load();
    } catch {
      toast.error('تعذر إنشاء الطلب');
    }
  };

  const approve = async () => {
    if (!approveTarget) return;
    try {
      await inpatientApi.approveRequest(approveTarget._id);
      toast.success('تم اعتماد الطلب');
      setApproveTarget(null);
      void load();
    } catch {
      toast.error('تعذر اعتماد الطلب');
    }
  };

  const reject = async (r: RequestRow) => {
    const reason = prompt('سبب الرفض:')?.trim();
    if (!reason) return;
    try {
      await inpatientApi.rejectRequest(r._id, reason);
      toast.success('تم رفض الطلب');
      void load();
    } catch {
      toast.error('تعذر رفض الطلب');
    }
  };

  const cancel = async (r: RequestRow) => {
    try {
      await inpatientApi.cancelRequest(r._id);
      toast.success('تم إلغاء الطلب');
      void load();
    } catch {
      toast.error('تعذر إلغاء الطلب');
    }
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <CardTitle className="flex items-center gap-2 text-lg"><ClipboardList className="h-5 w-5 text-primary" /> طلبات التنويم</CardTitle>
          <div className="flex items-center gap-2">
            <Select
              label=""
              value={status}
              onChange={(e) => { setStatus(e.target.value); setPageState((p) => ({ ...p, page: 1 })); }}
              options={[
                { value: '', label: 'جميع الحالات' },
                { value: 'requested', label: 'قيد الطلب' },
                { value: 'approved', label: 'معتمد' },
                { value: 'rejected', label: 'مرفوض' },
                { value: 'cancelled', label: 'ملغي' },
                { value: 'converted', label: 'تم التنويم' },
              ]}
            />
            {canRequest && (
              <Button size="sm" onClick={() => { setCreateOpen(true); setPatientQuery(''); setPatients([]); }}>
                <PlusCircle className="h-4 w-4 ml-1" /> طلب تنويم
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-right text-muted-foreground border-b">
                  <th className="py-2 px-3">المريض</th>
                  <th className="py-2 px-3">السبب</th>
                  <th className="py-2 px-3">النوع</th>
                  <th className="py-2 px-3">الأولوية</th>
                  <th className="py-2 px-3">الحالة</th>
                  <th className="py-2 px-3">إجراءات</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={6} className="py-8 text-center text-muted-foreground">جارٍ التحميل...</td></tr>
                ) : rows.length === 0 ? (
                  <tr><td colSpan={6} className="py-8 text-center text-muted-foreground">لا توجد طلبات</td></tr>
                ) : (
                  rows.map((r) => {
                    const m = statusMeta[r.status] || { label: r.status, variant: 'outline' as const };
                    return (
                      <tr key={r._id} className="border-b last:border-0 hover:bg-muted/40">
                        <td className="py-2 px-3">
                          <p className="font-medium">{r.patient?.name}</p>
                          <p className="font-mono text-xs text-muted-foreground">{r.patient?.mrn}</p>
                        </td>
                        <td className="py-2 px-3 max-w-[260px] truncate">{r.reason}</td>
                        <td className="py-2 px-3">{r.admissionType || '-'}</td>
                        <td className="py-2 px-3">{r.priority || '-'}</td>
                        <td className="py-2 px-3"><Badge variant={m.variant}>{m.label}</Badge></td>
                        <td className="py-2 px-3"><RowActions>
                          {r.status === 'requested' && (
                            <div className="flex gap-1.5">
                              {canApprove && <Button size="sm" variant="success" onClick={() => setApproveTarget(r)}>اعتماد</Button>}
                              {canApprove && <Button size="sm" variant="destructive" onClick={() => void reject(r)}>رفض</Button>}
                              {canRequest && <Button size="sm" variant="outline" onClick={() => void cancel(r)}>إلغاء</Button>}
                            </div>
                          )}
                          {(r.status === 'approved' || r.status === 'converted') && canManageBed && canViewBeds && (
                            <Button size="sm" disabled={r.status === 'converted'}>تنويم مباشر</Button>
                          )}
                        </RowActions></td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
          <div className="mt-4"><Pagination {...pageState} onChange={(page) => setPageState((p) => ({ ...p, page }))} label="طلب" /></div>
        </CardContent>
      </Card>

      <Modal isOpen={createOpen} onClose={() => setCreateOpen(false)} title="طلب تنويم جديد">
        <div className="space-y-3">
          <div>
            <label className="text-sm font-medium mb-1 block">بحث عن مريض *</label>
            <div className="relative">
              <Search className="absolute right-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input value={patientQuery} onChange={(e) => setPatientQuery(e.target.value)} placeholder="اسم المريض أو رقم الملف..." className="pr-8" />
            </div>
            {patients.length > 0 && (
              <div className="mt-1 max-h-40 overflow-y-auto rounded-lg border border-border/60">
                {patients.map((p) => (
                  <button
                    key={p._id}
                    type="button"
                    onClick={() => setForm((f) => ({ ...f, patient: p._id }))}
                    className={`w-full text-right px-3 py-2 text-sm hover:bg-muted/50 ${form.patient === p._id ? 'bg-primary/10' : ''}`}
                  >
                    {p.name} <span className="font-mono text-xs text-muted-foreground">{p.mrn}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
          <Input label="سبب التنويم *" value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} />
          <Select
            label="نوع التنويم"
            value={form.admissionType}
            onChange={(e) => setForm({ ...form, admissionType: e.target.value })}
            options={[
              { value: 'planned', label: 'مخطط' },
              { value: 'emergency', label: 'طوارئ' },
              { value: 'transfer', label: 'تحويل' },
            ]}
          />
          <Select
            label="الأولوية"
            value={form.priority}
            onChange={(e) => setForm({ ...form, priority: e.target.value })}
            options={[
              { value: 'routine', label: 'روتيني' },
              { value: 'urgent', label: 'عاجل' },
              { value: 'emergency', label: 'طارئ' },
            ]}
          />
          <div className="flex justify-end gap-2 mt-4">
            <Button variant="outline" onClick={() => setCreateOpen(false)}>إلغاء</Button>
            <Button onClick={() => void submit()}>إرسال</Button>
          </div>
        </div>
      </Modal>

      <Modal isOpen={!!approveTarget} onClose={() => setApproveTarget(null)} title="اعتماد طلب التنويم" size="sm">
        <p className="text-sm text-muted-foreground">يتم اعتماد الطلب للمريض: <b>{approveTarget?.patient?.name}</b>. بعد الاعتماد يمكن تحويله إلى تنويم فعلي من صفحة التنويم.</p>
        <div className="flex justify-end gap-2 mt-4">
          <Button variant="outline" onClick={() => setApproveTarget(null)}>إلغاء</Button>
          <Button variant="success" onClick={() => void approve()}>تأكيد الاعتماد</Button>
        </div>
      </Modal>
    </div>
  );
}
