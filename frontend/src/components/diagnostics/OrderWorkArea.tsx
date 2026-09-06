'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { diagnosticsApi } from '@/lib/api';
import { ORDER_STATUS_LABELS, PRIORITY_LABELS } from '@/lib/diagnosticsLabels';
import { useAppSelector } from '@/hooks/redux';
import toast from 'react-hot-toast';

interface LabValue {
  name: string;
  valueNumeric?: number | string;
  valueText?: string;
  unit?: string;
  refLow?: number | string;
  refHigh?: number | string;
  criticalLow?: number | string;
  criticalHigh?: number | string;
  flag?: string;
}

interface OrderDoc {
  _id: string;
  domain: 'lab' | 'radiology';
  orderNumber: string;
  status: string;
  priority: string;
  patient?: { name?: string; mrn?: string };
  orderingDoctor?: { user?: { name?: string } };
  items: Array<{ serviceName: string; bodyPart?: string }>;
  clinicalIndication?: string;
  specimen?: { type: string; accessionNumber: string; collectedAt: string; collectedByName?: string };
  performedAt?: string;
  completedAt?: string;
  cancellationReason?: string;
  billedInvoice?: { invoiceNumber: string; total: number; status: string };
}

interface ResultDoc {
  status: string;
  currentVersion: number;
  finalizedAt?: string;
  doctorNotes?: string;
  versions: Array<{
    version: number;
    values?: LabValue[];
    findings?: string;
    impression?: string;
    reportText?: string;
    amendmentReason?: string;
    enteredByName?: string;
    amendmentFlag?: string;
  }>;
}

const FLAG_LABELS: Record<string, { label: string; className: string }> = {
  normal: { label: 'طبيعي', className: 'bg-green-100 text-green-800' },
  low: { label: 'منخفض', className: 'bg-amber-100 text-amber-800' },
  high: { label: 'مرتفع', className: 'bg-orange-100 text-orange-800' },
  critical: { label: 'حرج', className: 'bg-red-100 text-red-800' },
  abnormal: { label: 'غير طبيعي', className: 'bg-purple-100 text-purple-800' },
  comment: { label: 'تعليق', className: 'bg-muted text-muted-foreground' },
};

export default function OrderWorkArea({ orderId }: { orderId: string }) {
  const { user } = useAppSelector((state) => state.auth);
  const role = user?.role || '';
  const isAdmin = role === 'hospital_admin';
  const canEditResults = ['lab_technician', 'radiology_technician'].includes(role) || isAdmin;

  const [order, setOrder] = useState<OrderDoc | null>(null);
  const [result, setResult] = useState<ResultDoc | null>(null);
  const [loading, setLoading] = useState(true);

  const [values, setValues] = useState<LabValue[]>([]);
  const [findings, setFindings] = useState('');
  const [impression, setImpression] = useState('');
  const [reportText, setReportText] = useState('');
  const [amendMode, setAmendMode] = useState(false);
  const [reviewNotes, setReviewNotes] = useState('');

  const load = useCallback(() => {
    setLoading(true);
    diagnosticsApi.get(orderId)
      .then((res) => {
        setOrder(res.data.order);
        setResult(res.data.result);
        const latest = res.data.result?.versions?.[res.data.result.currentVersion - 1];
        setValues(latest?.values || [{ name: '' }]);
        setFindings(latest?.findings || '');
        setImpression(latest?.impression || '');
        setReportText(latest?.reportText || '');
      })
      .catch(() => toast.error('تعذر تحميل الطلب'))
      .finally(() => setLoading(false));
  }, [orderId]);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) return <p className="text-muted-foreground">...جاري التحميل</p>;
  if (!order) return <p className="text-destructive">الطلب غير موجود</p>;

  const isDraft = result?.status === 'draft';
  const editable = canEditResults && (isDraft || amendMode);

  const buildPayload = () =>
    order.domain === 'lab'
      ? { values: values.filter((v) => v.name.trim()) }
      : { findings, impression: impression || undefined, reportText: reportText || undefined };

  const saveDraft = async () => {
    try {
      await diagnosticsApi.submitResult(order._id, buildPayload());
      toast.success('تم حفظ المسودة');
      load();
    } catch { /* interceptor */ }
  };

  const finalize = async () => {
    try {
      if (isDraft) await diagnosticsApi.submitResult(order._id, buildPayload());
      await diagnosticsApi.finalize(order._id);
      toast.success('تم اعتماد النتيجة');
      setAmendMode(false);
      load();
    } catch { /* interceptor */ }
  };

  const submitAmendment = async () => {
    const reason = window.prompt('سبب التعديل (مطلوب):');
    if (!reason) return;
    try {
      await diagnosticsApi.amend(order._id, { ...buildPayload(), reason });
      toast.success('تم تسجيل نسخة معدلة');
      setAmendMode(false);
      load();
    } catch { /* interceptor */ }
  };

  const latest = result?.versions?.[result.currentVersion - 1];
  const isFinalish = result?.status === 'final' || result?.status === 'amended';

  return (
    <div className="space-y-5">
      <div className="rounded-lg border p-4 space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono font-semibold">{order.orderNumber}</span>
          <Badge variant={order.priority === 'stat' ? 'destructive' : order.priority === 'urgent' ? 'default' : 'secondary'}>
            {PRIORITY_LABELS[order.priority]}
          </Badge>
          <Badge variant={order.status === 'completed' ? 'default' : order.status === 'cancelled' ? 'destructive' : 'secondary'}>
            {ORDER_STATUS_LABELS[order.status]}
          </Badge>
          {result && (
            <Badge variant="outline">
              النتيجة: {result.status === 'draft' ? 'مسودة' : result.status === 'final' ? `نهائية (نسخة ${result.currentVersion})` : `معدلة (نسخة ${result.currentVersion})`}
            </Badge>
          )}
        </div>
        <p className="text-sm text-muted-foreground">
          المريض: {order.patient?.name || '—'} • الطبيب: {order.orderingDoctor?.user?.name || '—'}
        </p>
        <ul className="text-sm list-disc pr-5">
          {order.items.map((i, idx) => (
            <li key={idx}>{i.serviceName}{i.bodyPart ? ` — ${i.bodyPart}` : ''}</li>
          ))}
        </ul>
        {order.clinicalIndication && <p className="text-sm">سبب الفحص: {order.clinicalIndication}</p>}
        {order.specimen && (
          <p className="text-sm">
            العينة: {order.specimen.type} — رقمها <span className="font-mono">{order.specimen.accessionNumber}</span>
          </p>
        )}
        {isAdmin && order.billedInvoice && (
          <p className="text-sm">الفاتورة: <span className="font-mono">{order.billedInvoice.invoiceNumber}</span> ({order.billedInvoice.total} ر.س)</p>
        )}
        {order.cancellationReason && <p className="text-sm text-destructive">سبب الإلغاء: {order.cancellationReason}</p>}
      </div>

      {/* ---------- result content ---------- */}
      {!result && (
        <div className="rounded-lg border p-6 text-center text-muted-foreground">
          لم تُدخل نتيجة بعد{canEditResults && order.status !== 'ordered' && order.status !== 'accepted' ? ' — سجّل التنفيذ ثم أدخل النتيجة' : ''}
        </div>
      )}

      {latest && !editable && (
        <div className="rounded-lg border p-4 space-y-3">
          {order.domain === 'lab' ? (
            <table className="w-full text-sm">
              <thead className="text-muted-foreground border-b">
                <tr>
                  <th className="p-2 text-right">الفحص</th>
                  <th className="p-2 text-right">القيمة</th>
                  <th className="p-2 text-right">الوحدة</th>
                  <th className="p-2 text-right">المعدل</th>
                  <th className="p-2 text-right">التقييم</th>
                </tr>
              </thead>
              <tbody>
                {(latest.values || []).map((v, i) => (
                  <tr key={i} className="border-b last:border-0">
                    <td className="p-2">{v.name}</td>
                    <td className="p-2 font-semibold">{v.valueNumeric ?? v.valueText ?? '—'}</td>
                    <td className="p-2">{v.unit || '—'}</td>
                    <td className="p-2">{v.refLow != null || v.refHigh != null ? `${v.refLow ?? ''} - ${v.refHigh ?? ''}` : '—'}</td>
                    <td className="p-2">
                      <span className={`px-2 py-0.5 rounded-full text-xs ${FLAG_LABELS[v.flag || 'comment']?.className}`}>
                        {FLAG_LABELS[v.flag || 'comment']?.label}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <div className="space-y-2 text-sm">
              <p><b>الموجودات:</b> {latest.findings}</p>
              {latest.impression && <p><b>الانطباع:</b> {latest.impression}</p>}
              {latest.reportText && <p className="whitespace-pre-line"><b>التقرير:</b> {latest.reportText}</p>}
            </div>
          )}
          {latest.amendmentReason && (
            <p className="text-xs text-muted-foreground">سبب التعديل في هذه النسخة: {latest.amendmentReason}</p>
          )}
          {result?.doctorNotes && (
            <p className="text-sm rounded-md bg-muted p-2"><b>ملاحظات الطبيب:</b> {result.doctorNotes}</p>
          )}
          {role === 'doctor' && isFinalish && (
            <div className="flex flex-wrap items-end gap-2 pt-2 border-t">
              <div className="flex-1 min-w-[220px]">
                <label className="text-xs text-muted-foreground">مراجعة الطبيب / ملاحظات</label>
                <Input value={reviewNotes} onChange={(e) => setReviewNotes(e.target.value)} placeholder="أضف ملاحظتك السريرية..." />
              </div>
              <Button
                onClick={async () => {
                  try {
                    await diagnosticsApi.review(order._id, reviewNotes);
                    toast.success('تمت المراجعة');
                    load();
                  } catch { /* interceptor */ }
                }}
              >
                حفظ المراجعة
              </Button>
            </div>
          )}
        </div>
      )}

      {editable && (
        <div className="rounded-lg border p-4 space-y-4">
          {amendMode && (
            <p className="text-sm bg-amber-50 border border-amber-200 rounded-md p-2">
              وضع التعديل: سيتم إضافة نسخة جديدة مع الحفاظ على كل النسخ السابقة دون تغيير.
            </p>
          )}
          {order.domain === 'lab' ? (
            <div className="space-y-2">
              <div className="grid grid-cols-6 gap-2 text-xs text-muted-foreground">
                <span>اسم الفحص</span><span>القيمة</span><span>الوحدة</span><span>من</span><span>إلى</span><span></span>
              </div>
              {values.map((v, i) => (
                <div key={i} className="grid grid-cols-6 gap-2">
                  <Input placeholder="Hb" value={v.name} onChange={(e) => setValues(values.map((x, j) => j === i ? { ...x, name: e.target.value } : x))} />
                  <Input placeholder="قيمة" value={v.valueNumeric ?? ''} onChange={(e) => setValues(values.map((x, j) => j === i ? { ...x, valueNumeric: e.target.value } : x))} />
                  <Input placeholder="وحدة" value={v.unit || ''} onChange={(e) => setValues(values.map((x, j) => j === i ? { ...x, unit: e.target.value } : x))} />
                  <Input placeholder="حد أدنى" value={v.refLow ?? ''} onChange={(e) => setValues(values.map((x, j) => j === i ? { ...x, refLow: e.target.value } : x))} />
                  <Input placeholder="حد أعلى" value={v.refHigh ?? ''} onChange={(e) => setValues(values.map((x, j) => j === i ? { ...x, refHigh: e.target.value } : x))} />
                  <Button variant="ghost" size="sm" onClick={() => setValues(values.filter((_, j) => j !== i))}>حذف</Button>
                </div>
              ))}
              <Button size="sm" variant="outline" onClick={() => setValues([...values, { name: '' }])}>+ إضافة قيمة</Button>
            </div>
          ) : (
            <div className="space-y-3">
              <div>
                <label className="text-xs text-muted-foreground">الموجودات *</label>
                <textarea className="w-full rounded-md border p-2 text-sm min-h-[90px]" value={findings} onChange={(e) => setFindings(e.target.value)} />
              </div>
              <div>
                <label className="text-xs text-muted-foreground">الانطباع التشخيصي</label>
                <textarea className="w-full rounded-md border p-2 text-sm min-h-[60px]" value={impression} onChange={(e) => setImpression(e.target.value)} />
              </div>
              <div>
                <label className="text-xs text-muted-foreground">نص التقرير الكامل</label>
                <textarea className="w-full rounded-md border p-2 text-sm min-h-[120px]" value={reportText} onChange={(e) => setReportText(e.target.value)} />
              </div>
            </div>
          )}
          <div className="flex gap-2">
            {isDraft && <Button variant="outline" onClick={saveDraft}>حفظ كمسودة</Button>}
            {isDraft && <Button onClick={finalize}>اعتماد النتيجة نهائياً</Button>}
            {amendMode && isFinalish && <Button onClick={submitAmendment}>إصدار نسخة معدلة</Button>}
            {amendMode && (
              <Button variant="ghost" onClick={() => { setAmendMode(false); load(); }}>تراجع</Button>
            )}
          </div>
        </div>
      )}

      {canEditResults && isFinalish && !amendMode && (
        <Button variant="secondary" onClick={() => setAmendMode(true)}>تعديل رسمي للنتيجة</Button>
      )}

      <Link href={order.domain === 'lab' ? '/lab/queue' : '/radiology/queue'} className="text-sm underline text-primary">
        رجوع إلى قائمة الانتظار
      </Link>
    </div>
  );
}
