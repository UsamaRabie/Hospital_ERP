'use client';
import RowActions from '@/components/shared/RowActions';
import { DATE_LOCALE, NUMBER_LOCALE } from '@/lib/format';

import { useCallback, useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Modal } from '@/components/ui/modal';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import Pagination, { PaginationState } from '@/components/shared/Pagination';
import { insuranceApi, patientsAdminApi, servicesApi } from '@/lib/api';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';
import { useAppSelector } from '@/hooks/redux';
import toast from 'react-hot-toast';
import { FileText, PlusCircle, Search, Send, CheckCircle, XCircle, Ban, Trash2 } from 'lucide-react';
import Link from 'next/link';

/* GET /insurance/claims answers { data: [...], pagination }. A claim carries
   its patient, its policy (insurer + plan) and the amounts under totals. */
interface ClaimRow {
  _id: string;
  claimNumber: string;
  patient?: { _id: string; user?: { name?: string } };
  policy?: { _id: string; insurer?: { _id: string; name?: string }; plan?: { _id: string; name?: string } };
  totals?: {
    totalBilled?: number;
    totalApproved?: number;
    totalRejected?: number;
    patientResponsibility?: number;
    insurerResponsibility?: number;
  };
  status: string;
  createdAt: string;
}

const patientName = (p?: ClaimRow['patient']) => p?.user?.name || '-';

const statusBadge = (s: string) => {
  const map: Record<string, { label: string; variant: 'default' | 'secondary' | 'destructive' | 'outline' }> = {
    draft: { label: 'مسودة', variant: 'secondary' },
    ready: { label: 'جاهز للإرسال', variant: 'outline' },
    submitted: { label: 'مرسل', variant: 'default' },
    accepted: { label: 'مقبول من الشركة', variant: 'default' },
    partially_approved: { label: 'مقبول جزئياً', variant: 'default' },
    approved: { label: 'مقبول', variant: 'default' },
    rejected: { label: 'مرفوض', variant: 'destructive' },
    cancelled: { label: 'ملغي', variant: 'destructive' },
  };
  const info = map[s] || { label: s, variant: 'secondary' as const };
  return <Badge variant={info.variant}>{info.label}</Badge>;
};

export default function ClaimsBoard() {
  const user = useAppSelector((s) => s.auth.user);
  const canCreate = hasPermission(user?.permissions, PERMISSIONS.INSURANCE_CREATE_CLAIM);
  const canSubmit = hasPermission(user?.permissions, PERMISSIONS.INSURANCE_SUBMIT_CLAIM);
  const canDecide = hasPermission(user?.permissions, PERMISSIONS.INSURANCE_DECIDE_CLAIM);
  const canCancel = hasPermission(user?.permissions, PERMISSIONS.INSURANCE_CANCEL_CLAIM);

  const [rows, setRows] = useState<ClaimRow[]>([]);
  const [pageState, setPageState] = useState<PaginationState>({ page: 1, pages: 1, total: 0 });
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);

  /* POST /insurance/claims takes patientId, policyId, an optional visitId and at
     least one line { lineType, descriptionSnapshot, codeSnapshot, quantity,
     unitPrice }. The policy comes from the patient's own policies, the lines from
     the billable service catalog. */
  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState({ patientId: '', patientSearch: '', policyId: '', visitId: '', notes: '' });
  const [claimLines, setClaimLines] = useState<Array<{ serviceId: string; quantity: string; unitPrice: string }>>([]);
  const [patientResults, setPatientResults] = useState<Array<{ value: string; label: string }>>([]);
  const [policyOptions, setPolicyOptions] = useState<Array<{ value: string; label: string }>>([]);
  const [serviceOptions, setServiceOptions] = useState<Array<{ _id: string; code?: string; name: string; defaultPrice?: number }>>([]);

  const [decideModal, setDecideModal] = useState<ClaimRow | null>(null);
  /* POST /insurance/claims/:id/decision wants one entry per claim line */
  const [decideLines, setDecideLines] = useState<Array<{ lineId: string; requestedAmount: number; approvedAmount: string }>>([]);
  const [decideForm, setDecideForm] = useState({ decision: 'approved', reason: '', reference: '' });

  const [cancelModal, setCancelModal] = useState<ClaimRow | null>(null);
  const [cancelReason, setCancelReason] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await insuranceApi.listClaims({ search: search || undefined, status: statusFilter || undefined, page: pageState.page, limit: 15 });
      const d = res.data as { data?: ClaimRow[]; pagination?: PaginationState };
      setRows(d.data || []);
      if (d.pagination) setPageState(d.pagination);
    } catch {
      toast.error('تعذر تحميل المطالبات');
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, pageState.page]);

  useEffect(() => { void load(); }, [load]);

  const searchPatients = async (q: string) => {
    if (q.length < 2) { setPatientResults([]); return; }
    try {
      const res = await patientsAdminApi.search(q, 1, 10);
      const d = res.data as { patients?: Array<{ _id: string; user?: { name?: string } }> };
      setPatientResults((d.patients || []).map((p) => ({ value: p._id, label: p.user?.name || p._id })));
    } catch { setPatientResults([]); }
  };

  const pickPatient = async (id: string, label: string) => {
    setCreateForm((f) => ({ ...f, patientId: id, patientSearch: label, policyId: '' }));
    setPatientResults([]);
    try {
      const res = await insuranceApi.getPatientPolicies(id);
      const policies = (res.data as { data?: Array<{ _id: string; memberNumber?: string; insurer?: { name?: string }; plan?: { name?: string } }> }).data || [];
      setPolicyOptions(policies.map((p) => ({
        value: p._id,
        label: [p.insurer?.name, p.plan?.name, p.memberNumber].filter(Boolean).join(' - ') || p._id,
      })));
    } catch {
      setPolicyOptions([]);
      toast.error('تعذر تحميل بوليصات المريض');
    }
  };

  const openCreate = async () => {
    setCreateOpen(true);
    setCreateForm({ patientId: '', patientSearch: '', policyId: '', visitId: '', notes: '' });
    setClaimLines([]);
    setPolicyOptions([]);
    setPatientResults([]);
    if (serviceOptions.length === 0) {
      try {
        const res = await servicesApi.list({ limit: 100, active: 'true' });
        setServiceOptions((res.data as { services?: typeof serviceOptions }).services || []);
      } catch {
        toast.error('تعذر تحميل دليل الخدمات');
      }
    }
  };

  const createClaim = async () => {
    if (!createForm.patientId) return toast.error('يجب اختيار المريض');
    if (!createForm.policyId) return toast.error('يجب اختيار البوليصة');
    const lines = claimLines.filter((l) => l.serviceId && Number(l.quantity) > 0);
    if (lines.length === 0) return toast.error('يجب إضافة بند واحد على الأقل');
    const payload = {
      patientId: createForm.patientId,
      policyId: createForm.policyId,
      visitId: createForm.visitId.trim() || undefined,
      notes: createForm.notes.trim() || undefined,
      lines: lines.map((l) => {
        const svc = serviceOptions.find((s) => s._id === l.serviceId);
        return {
          lineType: 'service',
          descriptionSnapshot: svc?.name || '',
          codeSnapshot: svc?.code || undefined,
          quantity: Number(l.quantity),
          unitPrice: Number(l.unitPrice) || 0,
        };
      }),
    };
    try {
      await insuranceApi.createClaim(payload);
      toast.success('تم إنشاء المطالبة');
      setCreateOpen(false);
      setClaimLines([]);
      void load();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(msg || 'فشل إنشاء المطالبة');
    }
  };

  const submitClaim = async (id: string) => {
    /* the lifecycle is draft -> ready -> submitted, so a draft is marked ready
       first; submitting a draft directly is refused by the API */
    try {
      const row = rows.find((r) => r._id === id);
      if (row?.status === 'draft') await insuranceApi.markReady(id);
      await insuranceApi.submitClaim(id);
      toast.success('تم إرسال المطالبة');
      void load();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(msg || 'تعذر إرسال المطالبة');
    }
  };

  const openDecide = async (row: ClaimRow) => {
    setDecideModal(row);
    setDecideForm({ decision: 'approved', reason: '', reference: '' });
    setDecideLines([]);
    try {
      const res = await insuranceApi.getClaim(row._id);
      const claim = (res.data as { data?: { lines?: Array<{ _id: string; requestedAmount?: number }> } }).data;
      setDecideLines((claim?.lines || []).map((l) => ({
        lineId: l._id,
        requestedAmount: Number(l.requestedAmount ?? 0),
        approvedAmount: String(l.requestedAmount ?? 0),
      })));
    } catch {
      toast.error('تعذر تحميل بنود المطالبة');
    }
  };

  const decideClaim = async () => {
    if (!decideModal) return;
    if (decideLines.length === 0) return toast.error('لا توجد بنود للبت فيها');
    const lines = decideLines.map((l) => {
      const approved = Math.min(Math.max(Number(l.approvedAmount) || 0, 0), l.requestedAmount);
      const rejected = Math.round((l.requestedAmount - approved) * 100) / 100;
      return {
        lineId: l.lineId,
        approvedAmount: approved,
        rejectedAmount: rejected,
        lineStatus: rejected === 0 ? 'approved' : approved === 0 ? 'rejected' : 'partially_approved',
      };
    });
    try {
      await insuranceApi.decideClaim(decideModal._id, {
        decision: decideForm.decision,
        lines,
        notes: decideForm.reason.trim() || undefined,
        approvalReference: decideForm.reference.trim() || undefined,
      });
      toast.success('تم اتخاذ القرار');
      setDecideModal(null);
      setDecideLines([]);
      void load();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(msg || 'فشل اتخاذ القرار');
    }
  };

  const cancelClaimAction = async () => {
    if (!cancelModal || !cancelReason.trim()) return toast.error('يجب إدخال سبب الإلغاء');
    try {
      await insuranceApi.cancelClaim(cancelModal._id, cancelReason);
      toast.success('تم إلغاء المطالبة');
      setCancelModal(null);
      setCancelReason('');
      void load();
    } catch {
      toast.error('تعذر إلغاء المطالبة');
    }
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <CardTitle className="flex items-center gap-2 text-lg"><FileText className="h-5 w-5 text-primary" /> المطالبات التأمينية</CardTitle>
          {canCreate && (
            <Button onClick={() => void openCreate()} size="sm"><PlusCircle className="h-4 w-4 ml-1" /> مطالبة جديدة</Button>
          )}
        </CardHeader>
        <CardContent>
          <div className="flex flex-col sm:flex-row gap-3 mb-4">
            <div className="relative flex-1">
              <Search className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input placeholder="بحث برقم المطالبة أو اسم المريض..." value={search} onChange={(e) => { setSearch(e.target.value); setPageState((p) => ({ ...p, page: 1 })); }} className="pr-9" />
            </div>
            <Select value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPageState((p) => ({ ...p, page: 1 })); }} options={[{ value: '', label: 'جميع الحالات' }, { value: 'draft', label: 'مسودة' }, { value: 'ready', label: 'جاهز' }, { value: 'submitted', label: 'مرسل' }, { value: 'accepted', label: 'مقبول من الشركة' }, { value: 'partially_approved', label: 'مقبول جزئياً' }, { value: 'approved', label: 'مقبول' }, { value: 'rejected', label: 'مرفوض' }, { value: 'cancelled', label: 'ملغي' }]} className="w-full sm:w-48" />
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-right text-muted-foreground border-b">
                  <th className="py-2 px-3">رقم المطالبة</th>
                  <th className="py-2 px-3">المريض</th>
                  <th className="py-2 px-3">الشركة</th>
                  <th className="py-2 px-3">المبلغ المطالب</th>
                  <th className="py-2 px-3">المبلغ المدفوع</th>
                  <th className="py-2 px-3">الحالة</th>
                  <th className="py-2 px-3">التاريخ</th>
                  <th className="py-2 px-3">إجراءات</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={8} className="py-8 text-center text-muted-foreground">جارٍ التحميل...</td></tr>
                ) : rows.length === 0 ? (
                  <tr><td colSpan={8} className="py-8 text-center text-muted-foreground">لا توجد مطالبات</td></tr>
                ) : rows.map((row) => (
                  <tr key={row._id} className="border-b last:border-0 hover:bg-muted/40">
                    <td className="py-2 px-3 font-mono text-xs">{row.claimNumber}</td>
                    <td className="py-2 px-3">{patientName(row.patient)}</td>
                    <td className="py-2 px-3">{row.policy?.insurer?.name || '-'}</td>
                    <td className="py-2 px-3">{(row.totals?.totalBilled ?? 0).toLocaleString(NUMBER_LOCALE)}</td>
                    <td className="py-2 px-3">{(row.totals?.totalApproved ?? 0).toLocaleString(NUMBER_LOCALE)}</td>
                    <td className="py-2 px-3">{statusBadge(row.status)}</td>
                    <td className="py-2 px-3 text-xs">{row.createdAt ? new Date(row.createdAt).toLocaleDateString(DATE_LOCALE) : '-'}</td>
                    <td className="py-2 px-3"><RowActions>
                        <Link href={`/admin/insurance/claims/${row._id}`}>
                          <Button variant="outline" size="sm">عرض</Button>
                        </Link>
                        {canSubmit && (row.status === 'draft' || row.status === 'ready') && (
                          <Button size="sm" onClick={() => void submitClaim(row._id)}><Send className="h-3.5 w-3.5 ml-1" /> إرسال</Button>
                        )}
                        {canDecide && row.status === 'submitted' && (
                          <Button variant="outline" size="sm" onClick={() => void openDecide(row)}>
                            <CheckCircle className="h-3.5 w-3.5 ml-1" /> قرار
                          </Button>
                        )}
                        {canCancel && ['draft', 'ready', 'submitted'].includes(row.status) && (
                          <Button variant="destructive" size="sm" onClick={() => { setCancelModal(row); setCancelReason(''); }}>
                            <Ban className="h-3.5 w-3.5 ml-1" /> إلغاء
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

      <Modal isOpen={createOpen} onClose={() => setCreateOpen(false)} title="مطالبة جديدة">
        <div className="space-y-3">
          <div className="relative">
            <Input label="بحث المريض *" value={createForm.patientSearch} onChange={(e) => { setCreateForm({ ...createForm, patientSearch: e.target.value, patientId: '', policyId: '' }); void searchPatients(e.target.value); }} />
            {patientResults.length > 0 && !createForm.patientId && (
              <div className="absolute z-50 top-full mt-1 w-full bg-background border rounded-lg shadow-lg max-h-40 overflow-y-auto">
                {patientResults.map((p) => (
                  <button key={p.value} className="w-full text-right px-3 py-2 text-sm hover:bg-muted" onClick={() => void pickPatient(p.value, p.label)}>{p.label}</button>
                ))}
              </div>
            )}
          </div>
          <Select label="البوليصة *" value={createForm.policyId} onChange={(e) => setCreateForm({ ...createForm, policyId: e.target.value })} options={[{ value: '', label: createForm.patientId ? 'اختر البوليصة...' : 'اختر المريض أولاً' }, ...policyOptions]} />
          <Input label="معرّف الزيارة (اختياري)" value={createForm.visitId} onChange={(e) => setCreateForm({ ...createForm, visitId: e.target.value })} />
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium">بنود المطالبة *</span>
              <Button type="button" variant="outline" size="sm" onClick={() => setClaimLines((l) => [...l, { serviceId: '', quantity: '1', unitPrice: '' }])}>
                <PlusCircle className="h-3.5 w-3.5 ml-1" /> إضافة بند
              </Button>
            </div>
            {claimLines.length === 0 && <p className="text-xs text-muted-foreground">لم تُضف بنود بعد.</p>}
            {claimLines.map((line, i) => (
              <div key={i} className="grid grid-cols-12 gap-2 items-end">
                <div className="col-span-6">
                  <Select label={i === 0 ? 'الخدمة' : ''} value={line.serviceId} onChange={(e) => {
                    const svc = serviceOptions.find((s) => s._id === e.target.value);
                    setClaimLines((rows) => rows.map((r, idx) => idx === i ? { ...r, serviceId: e.target.value, unitPrice: String(svc?.defaultPrice ?? '') } : r));
                  }} options={[{ value: '', label: 'اختر الخدمة...' }, ...serviceOptions.map((s) => ({ value: s._id, label: s.code ? `${s.name} (${s.code})` : s.name }))]} />
                </div>
                <div className="col-span-2"><Input label={i === 0 ? 'الكمية' : ''} type="number" value={line.quantity} onChange={(e) => setClaimLines((rows) => rows.map((r, idx) => idx === i ? { ...r, quantity: e.target.value } : r))} /></div>
                <div className="col-span-3"><Input label={i === 0 ? 'سعر الوحدة' : ''} type="number" value={line.unitPrice} onChange={(e) => setClaimLines((rows) => rows.map((r, idx) => idx === i ? { ...r, unitPrice: e.target.value } : r))} /></div>
                <div className="col-span-1"><Button type="button" variant="ghost" size="sm" onClick={() => setClaimLines((rows) => rows.filter((_, idx) => idx !== i))}><Trash2 className="h-4 w-4" /></Button></div>
              </div>
            ))}
            {claimLines.length > 0 && (
              <p className="text-xs text-muted-foreground">
                الإجمالي: {claimLines.reduce((sum, l) => sum + (Number(l.quantity) || 0) * (Number(l.unitPrice) || 0), 0).toLocaleString(NUMBER_LOCALE)}
              </p>
            )}
          </div>
          <Input label="ملاحظات" value={createForm.notes} onChange={(e) => setCreateForm({ ...createForm, notes: e.target.value })} />
          <div className="flex justify-end gap-2 mt-4">
            <Button variant="outline" onClick={() => setCreateOpen(false)}>إلغاء</Button>
            <Button onClick={() => void createClaim()}>إنشاء</Button>
          </div>
        </div>
      </Modal>

      <Modal isOpen={!!decideModal} onClose={() => setDecideModal(null)} title={`قرار المطالبة - ${decideModal?.claimNumber ?? ''}`}>
        <div className="space-y-3">
          <Select label="القرار" value={decideForm.decision} onChange={(e) => setDecideForm({ ...decideForm, decision: e.target.value })} options={[{ value: 'approved', label: 'مقبول' }, { value: 'rejected', label: 'مرفوض' }, { value: 'partially_approved', label: 'مقبول جزئياً' }]} />
          <div className="space-y-2">
            <span className="text-sm font-medium">المبالغ المعتمدة لكل بند</span>
            {decideLines.length === 0 && <p className="text-xs text-muted-foreground">جارٍ تحميل البنود...</p>}
            {decideLines.map((l, i) => (
              <div key={l.lineId} className="grid grid-cols-2 gap-2 items-end">
                <Input label={`المطلوب (بند ${i + 1})`} value={String(l.requestedAmount)} disabled />
                <Input label="المعتمد" type="number" value={l.approvedAmount} onChange={(e) => setDecideLines((rows) => rows.map((r, idx) => idx === i ? { ...r, approvedAmount: e.target.value } : r))} />
              </div>
            ))}
          </div>
          <Input label="رقم الموافقة (اختياري)" value={decideForm.reference} onChange={(e) => setDecideForm({ ...decideForm, reference: e.target.value })} />
          <Input label="السبب / الملاحظات" value={decideForm.reason} onChange={(e) => setDecideForm({ ...decideForm, reason: e.target.value })} />
          <div className="flex justify-end gap-2 mt-4">
            <Button variant="outline" onClick={() => setDecideModal(null)}>إلغاء</Button>
            <Button onClick={() => void decideClaim()}>تطبيق القرار</Button>
          </div>
        </div>
      </Modal>

      <Modal isOpen={!!cancelModal} onClose={() => setCancelModal(null)} title={`إلغاء المطالبة - ${cancelModal?.claimNumber ?? ''}`}>
        <div className="space-y-3">
          <Input label="سبب الإلغاء *" value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} />
          <div className="flex justify-end gap-2 mt-4">
            <Button variant="outline" onClick={() => setCancelModal(null)}>رجوع</Button>
            <Button variant="destructive" onClick={() => void cancelClaimAction()}>تأكيد الإلغاء</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
