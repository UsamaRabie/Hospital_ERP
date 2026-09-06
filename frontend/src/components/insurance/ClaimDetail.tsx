'use client';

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

interface ClaimLine {
  _id: string;
  service: { name: string; code?: string };
  quantity: number;
  unitPrice: number;
  total: number;
}

interface ClaimDetailData {
  _id: string;
  claimNumber: string;
  patient: { _id: string; name: string; phone?: string };
  company: { _id: string; name: string };
  plan: { _id: string; name: string; coveragePercent?: number };
  visit: { _id: string };
  lines: ClaimLine[];
  totalAmount: number;
  claimedAmount: number;
  approvedAmount: number;
  paidAmount: number;
  status: string;
  decision?: { decision: string; approvedAmount: number; reason: string; decidedBy: string; decidedAt: string };
  cancelReason?: string;
  createdAt: string;
  updatedAt: string;
}

const statusBadge = (s: string) => {
  const map: Record<string, { label: string; variant: 'default' | 'secondary' | 'destructive' | 'outline' }> = {
    draft: { label: 'مسودة', variant: 'secondary' },
    ready: { label: 'جاهز للإرسال', variant: 'outline' },
    submitted: { label: 'مرسل', variant: 'default' },
    under_review: { label: 'قيد المراجعة', variant: 'default' },
    approved: { label: 'مقبول', variant: 'default' },
    rejected: { label: 'مرفوض', variant: 'destructive' },
    paid: { label: 'مدفوع', variant: 'default' },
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
  const [decideForm, setDecideForm] = useState({ decision: 'approved', approvedAmount: '', reason: '' });

  const [cancelModal, setCancelModal] = useState(false);
  const [cancelReason, setCancelReason] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await insuranceApi.getClaim(claimId);
      setClaim(res.data as ClaimDetailData);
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
      await insuranceApi.submitClaim(claim._id);
      toast.success('تم إرسال المطالبة');
      void load();
    } catch {
      toast.error('تعذر إرسال المطالبة');
    }
  };

  const decideClaim = async () => {
    if (!claim) return;
    try {
      await insuranceApi.decideClaim(claim._id, { decision: decideForm.decision, approvedAmount: Number(decideForm.approvedAmount) || 0, reason: decideForm.reason });
      toast.success('تم اتخاذ القرار');
      setDecideModal(false);
      setDecideForm({ decision: 'approved', approvedAmount: '', reason: '' });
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
            <div className="flex justify-between"><span className="text-muted-foreground">المريض</span><span>{claim.patient?.name || '-'}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">الهاتف</span><span>{claim.patient?.phone || '-'}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">تاريخ الإنشاء</span><span>{new Date(claim.createdAt).toLocaleDateString('ar-EG')}</span></div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="text-base">بيانات التأمين</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            <div className="flex justify-between"><span className="text-muted-foreground">شركة التأمين</span><span>{claim.company?.name || '-'}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">الخطة</span><span>{claim.plan?.name || '-'}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">نسبة التغطية</span><span>{claim.plan?.coveragePercent || '-'}%</span></div>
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
                    <td className="py-2 px-3">{line.service?.name || '-'}{line.service?.code ? <span className="text-xs text-muted-foreground mr-1">({line.service.code})</span> : null}</td>
                    <td className="py-2 px-3">{line.quantity}</td>
                    <td className="py-2 px-3">{line.unitPrice.toLocaleString('ar-EG')}</td>
                    <td className="py-2 px-3 font-medium">{line.total.toLocaleString('ar-EG')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-col items-end gap-1 mt-4 pt-4 border-t text-sm">
            <div className="flex justify-between w-64"><span className="text-muted-foreground">الإجمالي</span><span>{claim.totalAmount.toLocaleString('ar-EG')}</span></div>
            <div className="flex justify-between w-64"><span className="text-muted-foreground">المبلغ المطالب</span><span className="font-bold">{claim.claimedAmount.toLocaleString('ar-EG')}</span></div>
            <div className="flex justify-between w-64"><span className="text-muted-foreground">المبلغ المعتمد</span><span className="font-bold text-emerald-600">{claim.approvedAmount.toLocaleString('ar-EG')}</span></div>
            <div className="flex justify-between w-64"><span className="text-muted-foreground">المبلغ المدفوع</span><span className="font-bold text-primary">{claim.paidAmount.toLocaleString('ar-EG')}</span></div>
          </div>
        </CardContent>
      </Card>

      {claim.decision && (
        <Card className={claim.decision.decision === 'approved' ? 'border-emerald-300' : 'border-red-300'}>
          <CardHeader><CardTitle className="text-base">قرار التأمين</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            <div className="flex justify-between"><span className="text-muted-foreground">القرار</span><span className="font-bold">{claim.decision.decision === 'approved' ? 'مقبول' : claim.decision.decision === 'rejected' ? 'مرفوض' : 'مقبول جزئياً'}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">المبلغ المعتمد</span><span>{claim.decision.approvedAmount.toLocaleString('ar-EG')}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">السبب</span><span>{claim.decision.reason || '-'}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">بتاريخ</span><span>{claim.decision.decidedAt ? new Date(claim.decision.decidedAt).toLocaleDateString('ar-EG') : '-'}</span></div>
          </CardContent>
        </Card>
      )}

      {claim.cancelReason && (
        <Card className="border-red-300">
          <CardHeader><CardTitle className="text-base">سبب الإلغاء</CardTitle></CardHeader>
          <CardContent><p className="text-sm">{claim.cancelReason}</p></CardContent>
        </Card>
      )}

      <div className="flex items-center gap-2">
        {canSubmit && (claim.status === 'draft' || claim.status === 'ready') && (
          <Button onClick={() => void submitClaim()}><Send className="h-4 w-4 ml-1" /> إرسال المطالبة</Button>
        )}
        {canDecide && claim.status === 'submitted' && (
          <Button onClick={() => { setDecideModal(true); setDecideForm({ decision: 'approved', approvedAmount: String(claim.claimedAmount), reason: '' }); }}>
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
          <Input label="المبلغ المعتمد" type="number" value={decideForm.approvedAmount} onChange={(e) => setDecideForm({ ...decideForm, approvedAmount: e.target.value })} />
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
