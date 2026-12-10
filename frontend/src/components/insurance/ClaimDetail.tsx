'use client';
import { DATE_LOCALE, NUMBER_LOCALE } from '@/lib/format';

import { useCallback, useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Modal } from '@/components/ui/modal';
import { Input } from '@/components/ui/input';
import { insuranceApi } from '@/lib/api';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';
import { useAppSelector } from '@/hooks/redux';
import toast from 'react-hot-toast';
import { FileText, ArrowRight, CheckCircle, XCircle, Ban, Send } from 'lucide-react';
import Link from 'next/link';

/* GET /insurance/claims/:id answers { data: claim }. A claim carries its
   patient, its policy (insurer + plan) and the amounts under totals; each line
   keeps a snapshot of what was billed. */
interface ClaimLine {
  _id: string;
  lineType: string;
  descriptionSnapshot: string;
  codeSnapshot?: string;
  quantity: number;
  unitPrice: number;
  grossAmount: number;
  requestedAmount?: number;
}

interface ClaimDetailData {
  _id: string;
  claimNumber: string;
  patient?: { _id: string; user?: { name?: string } };
  policy?: { _id: string; insurer?: { _id: string; name?: string }; plan?: { _id: string; name?: string; coveragePercent?: number } };
  visit?: { _id: string };
  lines: ClaimLine[];
  totals?: {
    totalBilled?: number;
    totalApproved?: number;
    totalRejected?: number;
    patientResponsibility?: number;
    insurerResponsibility?: number;
  };
  status: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

const patientName = (p?: ClaimDetailData['patient']) => p?.user?.name || '-';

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

interface Props {
  claimId: string;
}

export default function ClaimDetail({ claimId }: Props) {
  const user = useAppSelector((s) => s.auth.user);
  const canSubmit = hasPermission(user?.permissions, PERMISSIONS.INSURANCE_SUBMIT_CLAIM);
  const canDecide = hasPermission(user?.permissions, PERMISSIONS.INSURANCE_DECIDE_CLAIM);
  const canCancel = hasPermission(user?.permissions, PERMISSIONS.INSURANCE_CANCEL_CLAIM);

  const [claim, setClaim] = useState<ClaimDetailData | null>(null);
  const [loading, setLoading] = useState(true);

  const [decideModal, setDecideModal] = useState(false);
  /* POST /insurance/claims/:id/decision wants one entry per claim line */
  const [decideForm, setDecideForm] = useState({ decision: 'approved', reason: '', reference: '' });
  const [decideLines, setDecideLines] = useState<Array<{ lineId: string; requestedAmount: number; approvedAmount: string }>>([]);

  const [cancelModal, setCancelModal] = useState(false);
  const [cancelReason, setCancelReason] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await insuranceApi.getClaim(claimId);
      setClaim((res.data as { data: ClaimDetailData }).data);
    } catch {
      toast.error('تعذر تحميل تفاصيل المطالبة');
    } finally {
      setLoading(false);
    }
  }, [claimId]);

  useEffect(() => { void load(); }, [load]);

  const submitClaim = async () => {
    if (!claim) return;
    try {
      /* draft -> ready -> submitted, the order the API enforces */
      if (claim.status === 'draft') await insuranceApi.markReady(claim._id);
      await insuranceApi.submitClaim(claim._id);
      toast.success('تم إرسال المطالبة');
      void load();
    } catch {
      toast.error('تعذر إرسال المطالبة');
    }
  };

  const openDecide = () => {
    if (!claim) return;
    setDecideLines((claim.lines || []).map((l) => ({
      lineId: l._id,
      requestedAmount: Number((l as { requestedAmount?: number }).requestedAmount ?? 0),
      approvedAmount: String((l as { requestedAmount?: number }).requestedAmount ?? 0),
    })));
    setDecideForm({ decision: 'approved', reason: '', reference: '' });
    setDecideModal(true);
  };

  const decideClaim = async () => {
    if (!claim) return;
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
      await insuranceApi.decideClaim(claim._id, {
        decision: decideForm.decision,
        lines,
        notes: decideForm.reason.trim() || undefined,
        approvalReference: decideForm.reference.trim() || undefined,
      });
      toast.success('تم اتخاذ القرار');
      setDecideModal(false);
      setDecideLines([]);
      void load();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(msg || 'فشل اتخاذ القرار');
    }
  };

  const cancelClaimAction = async () => {
    if (!claim || !cancelReason.trim()) return toast.error('يجب إدخال سبب الإلغاء');
    try {
      await insuranceApi.cancelClaim(claim._id, cancelReason);
      toast.success('تم إلغاء المطالبة');
      setCancelModal(false);
      setCancelReason('');
      void load();
    } catch {
      toast.error('تعذر إلغاء المطالبة');
    }
  };

  if (loading) {
    return <div className="py-12 text-center text-muted-foreground">جارٍ التحميل...</div>;
  }

  if (!claim) {
    return <div className="py-12 text-center text-muted-foreground">المطالبة غير موجودة</div>;
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <Link href="/admin/insurance/claims">
          <Button variant="ghost" size="sm"><ArrowRight className="h-4 w-4" /> العودة</Button>
        </Link>
        <h2 className="text-xl font-bold flex items-center gap-2"><FileText className="h-5 w-5 text-primary" /> مطالبة {claim.claimNumber}</h2>
        {statusBadge(claim.status)}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card>
          <CardHeader><CardTitle className="text-base">بيانات المطالبة</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            <div className="flex justify-between"><span className="text-muted-foreground">رقم المطالبة</span><span className="font-mono">{claim.claimNumber}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">المريض</span><span>{patientName(claim.patient)}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">تاريخ الإنشاء</span><span>{new Date(claim.createdAt).toLocaleDateString(DATE_LOCALE)}</span></div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="text-base">بيانات التأمين</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            <div className="flex justify-between"><span className="text-muted-foreground">شركة التأمين</span><span>{claim.policy?.insurer?.name || '-'}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">الخطة</span><span>{claim.policy?.plan?.name || '-'}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">نسبة التغطية</span><span>{claim.policy?.plan?.coveragePercent ?? '-'}%</span></div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader><CardTitle className="text-base">بنود المطالبة</CardTitle></CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-right text-muted-foreground border-b">
                  <th className="py-2 px-3">الخدمة</th>
                  <th className="py-2 px-3">الكمية</th>
                  <th className="py-2 px-3">سعر الوحدة</th>
                  <th className="py-2 px-3">الإجمالي</th>
                </tr>
              </thead>
              <tbody>
                {(claim.lines || []).map((line) => (
                  <tr key={line._id} className="border-b last:border-0">
                    <td className="py-2 px-3">{line.descriptionSnapshot || '-'}{line.codeSnapshot ? <span className="text-xs text-muted-foreground mr-1">({line.codeSnapshot})</span> : null}</td>
                    <td className="py-2 px-3">{line.quantity}</td>
                    <td className="py-2 px-3">{Number(line.unitPrice ?? 0).toLocaleString(NUMBER_LOCALE)}</td>
                    <td className="py-2 px-3 font-medium">{Number(line.grossAmount ?? 0).toLocaleString(NUMBER_LOCALE)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-col items-end gap-1 mt-4 pt-4 border-t text-sm">
            <div className="flex justify-between w-64"><span className="text-muted-foreground">إجمالي المطالَب به</span><span>{Number(claim.totals?.totalBilled ?? 0).toLocaleString(NUMBER_LOCALE)}</span></div>
            <div className="flex justify-between w-64"><span className="text-muted-foreground">المبلغ المعتمد</span><span className="font-bold text-emerald-600">{Number(claim.totals?.totalApproved ?? 0).toLocaleString(NUMBER_LOCALE)}</span></div>
            <div className="flex justify-between w-64"><span className="text-muted-foreground">المبلغ المرفوض</span><span className="font-bold text-red-600">{Number(claim.totals?.totalRejected ?? 0).toLocaleString(NUMBER_LOCALE)}</span></div>
            <div className="flex justify-between w-64"><span className="text-muted-foreground">حصة المريض</span><span>{Number(claim.totals?.patientResponsibility ?? 0).toLocaleString(NUMBER_LOCALE)}</span></div>
            <div className="flex justify-between w-64"><span className="text-muted-foreground">حصة شركة التأمين</span><span className="font-bold text-primary">{Number(claim.totals?.insurerResponsibility ?? 0).toLocaleString(NUMBER_LOCALE)}</span></div>
          </div>
        </CardContent>
      </Card>

      {/* The claim schema keeps a decision per line (lineStatus + approvedAmount)
         and the cancellation reason in notes, so there is no claim-level decision
         or cancelReason block to render here. */}

      <div className="flex items-center gap-2">
        {canSubmit && (claim.status === 'draft' || claim.status === 'ready') && (
          <Button onClick={() => void submitClaim()}><Send className="h-4 w-4 ml-1" /> إرسال المطالبة</Button>
        )}
        {canDecide && claim.status === 'submitted' && (
          <Button onClick={openDecide}>
            <CheckCircle className="h-4 w-4 ml-1" /> اتخاذ قرار
          </Button>
        )}
        {canCancel && ['draft', 'ready', 'submitted'].includes(claim.status) && (
          <Button variant="destructive" onClick={() => setCancelModal(true)}><Ban className="h-4 w-4 ml-1" /> إلغاء المطالبة</Button>
        )}
      </div>

      <Modal isOpen={decideModal} onClose={() => setDecideModal(false)} title="قرار المطالبة">
        <div className="space-y-3">
          <Input label="القرار" value={decideForm.decision} onChange={(e) => setDecideForm({ ...decideForm, decision: e.target.value })} />
          <div className="space-y-2">
            <span className="text-sm font-medium">المبالغ المعتمدة لكل بند</span>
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
            <Button variant="outline" onClick={() => setDecideModal(false)}>إلغاء</Button>
            <Button onClick={() => void decideClaim()}>تطبيق القرار</Button>
          </div>
        </div>
      </Modal>

      <Modal isOpen={cancelModal} onClose={() => setCancelModal(false)} title="إلغاء المطالبة">
        <div className="space-y-3">
          <Input label="سبب الإلغاء *" value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} />
          <div className="flex justify-end gap-2 mt-4">
            <Button variant="outline" onClick={() => setCancelModal(false)}>رجوع</Button>
            <Button variant="destructive" onClick={() => void cancelClaimAction()}>تأكيد الإلغاء</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
