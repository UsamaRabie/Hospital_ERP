'use client';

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
import { FileText, PlusCircle, Search, Send, CheckCircle, XCircle, Ban } from 'lucide-react';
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

  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState({ patientId: '', visitId: '', companyId: '', planId: '' });

  const [decideModal, setDecideModal] = useState<ClaimRow | null>(null);
  const [decideForm, setDecideForm] = useState({ decision: 'approved', approvedAmount: '', reason: '' });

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

  const createClaim = async () => {
    if (!createForm.patientId || !createForm.visitId || !createForm.companyId || !createForm.planId) {
      return toast.error('يجب تعبئة جميع الحقول');
    }
    try {
      await insuranceApi.createClaim(createForm);
      toast.success('تم إنشاء المطالبة');
      setCreateOpen(false);
      setCreateForm({ patientId: '', visitId: '', companyId: '', planId: '' });
      void load();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(msg || 'فشل إنشاء المطالبة');
    }
  };

  const submitClaim = async (id: string) => {
    try {
      await insuranceApi.submitClaim(id);
      toast.success('تم إرسال المطالبة');
      void load();
    } catch {
      toast.error('تعذر إرسال المطالبة');
    }
  };

  const decideClaim = async () => {
    if (!decideModal) return;
    try {
      await insuranceApi.decideClaim(decideModal._id, { decision: decideForm.decision, approvedAmount: Number(decideForm.approvedAmount) || 0, reason: decideForm.reason });
      toast.success('تم اتخاذ القرار');
      setDecideModal(null);
      setDecideForm({ decision: 'approved', approvedAmount: '', reason: '' });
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
            <Button onClick={() => setCreateOpen(true)} size="sm"><PlusCircle className="h-4 w-4 ml-1" /> مطالبة جديدة</Button>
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
                    <td className="py-2 px-3">{(row.totals?.totalBilled ?? 0).toLocaleString('ar-EG')}</td>
                    <td className="py-2 px-3">{(row.totals?.totalApproved ?? 0).toLocaleString('ar-EG')}</td>
                    <td className="py-2 px-3">{statusBadge(row.status)}</td>
                    <td className="py-2 px-3 text-xs">{row.createdAt ? new Date(row.createdAt).toLocaleDateString('ar-EG') : '-'}</td>
                    <td className="py-2 px-3">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <Link href={`/admin/insurance/claims/${row._id}`}>
                          <Button variant="outline" size="sm">عرض</Button>
                        </Link>
                        {canSubmit && (row.status === 'draft' || row.status === 'ready') && (
                          <Button size="sm" onClick={() => void submitClaim(row._id)}><Send className="h-3.5 w-3.5 ml-1" /> إرسال</Button>
                        )}
                        {canDecide && row.status === 'submitted' && (
                          <Button variant="outline" size="sm" onClick={() => { setDecideModal(row); setDecideForm({ decision: 'approved', approvedAmount: String(row.totals?.totalBilled ?? 0), reason: '' }); }}>
                            <CheckCircle className="h-3.5 w-3.5 ml-1" /> قرار
                          </Button>
                        )}
                        {canCancel && ['draft', 'ready', 'submitted'].includes(row.status) && (
                          <Button variant="destructive" size="sm" onClick={() => { setCancelModal(row); setCancelReason(''); }}>
                            <Ban className="h-3.5 w-3.5 ml-1" /> إلغاء
                          </Button>
                        )}
                      </div>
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
          <Input label="معرّف المريض *" value={createForm.patientId} onChange={(e) => setCreateForm({ ...createForm, patientId: e.target.value })} />
          <Input label="معرّف الزيارة *" value={createForm.visitId} onChange={(e) => setCreateForm({ ...createForm, visitId: e.target.value })} />
          <Input label="معرّف الشركة *" value={createForm.companyId} onChange={(e) => setCreateForm({ ...createForm, companyId: e.target.value })} />
          <Input label="معرّف الخطة *" value={createForm.planId} onChange={(e) => setCreateForm({ ...createForm, planId: e.target.value })} />
          <div className="flex justify-end gap-2 mt-4">
            <Button variant="outline" onClick={() => setCreateOpen(false)}>إلغاء</Button>
            <Button onClick={() => void createClaim()}>إنشاء</Button>
          </div>
        </div>
      </Modal>

      <Modal isOpen={!!decideModal} onClose={() => setDecideModal(null)} title={`قرار المطالبة - ${decideModal?.claimNumber ?? ''}`}>
        <div className="space-y-3">
          <Select label="القرار" value={decideForm.decision} onChange={(e) => setDecideForm({ ...decideForm, decision: e.target.value })} options={[{ value: 'approved', label: 'مقبول' }, { value: 'rejected', label: 'مرفوض' }, { value: 'partially_approved', label: 'مقبول جزئياً' }]} />
          {decideForm.decision !== 'rejected' && (
            <Input label="المبلغ المعتمد" type="number" value={decideForm.approvedAmount} onChange={(e) => setDecideForm({ ...decideForm, approvedAmount: e.target.value })} />
          )}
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
