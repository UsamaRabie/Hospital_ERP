'use client';

import { useCallback, useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Select } from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import { inpatientApi } from '@/lib/api';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';
import { useAppSelector } from '@/hooks/redux';
import toast from 'react-hot-toast';
import { FileHeart, LogOut } from 'lucide-react';

interface AdmissionOpt { _id: string; admissionNumber?: string; patient?: { name: string; mrn?: string }; bed?: { bedNumber: string }; ward?: { name: string }; status: string; }

interface Plan { dischargeReadiness?: string; followUpRequired?: boolean; followUpInstructions?: string; }
interface Summary { _id: string; summaryNumber?: string; status: string; dischargeDisposition?: string; admissionDiagnosis?: string; dischargeDiagnosis?: string; hospitalCourse?: string; conditionAtDischarge?: string; followUp?: string; instructions?: string; doctor?: { name?: string }; }

export default function DischargeManager() {
  const user = useAppSelector((s) => s.auth.user);
  const canPlan = hasPermission(user?.permissions, PERMISSIONS.INPATIENT_DISCHARGE);
  const canSummary = hasPermission(user?.permissions, PERMISSIONS.INPATIENT_DISCHARGE_SUMMARY);

  const [admissions, setAdmissions] = useState<AdmissionOpt[]>([]);
  const [admId, setAdmId] = useState('');
  const [plan, setPlan] = useState<Plan | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [planForm, setPlanForm] = useState({ dischargeReadiness: 'planned', followUpRequired: false, followUpInstructions: '' });
  const [sumForm, setSumForm] = useState({ dischargeDisposition: 'home', admissionDiagnosis: '', dischargeDiagnosis: '', hospitalCourse: '', conditionAtDischarge: '', followUp: '', instructions: '' });

  useEffect(() => {
    inpatientApi.admissions({ status: 'admitted', limit: 200 })
      .then((r) => setAdmissions(((r.data as { items?: AdmissionOpt[] }).items) || []))
      .catch(() => undefined);
  }, []);

  const load = useCallback(async () => {
    if (!admId) return;
    try {
      const [p, s] = await Promise.all([
        inpatientApi.dischargePlan(admId).then((r) => r.data as Plan).catch(() => null),
        inpatientApi.dischargeSummary(admId).then((r) => r.data as Summary).catch(() => null),
      ]);
      setPlan(p);
      setSummary(s);
      if (p) setPlanForm({ dischargeReadiness: p.dischargeReadiness || 'planned', followUpRequired: !!p.followUpRequired, followUpInstructions: p.followUpInstructions || '' });
      if (s) setSumForm({
        dischargeDisposition: s.dischargeDisposition || 'home',
        admissionDiagnosis: s.admissionDiagnosis || '',
        dischargeDiagnosis: s.dischargeDiagnosis || '',
        hospitalCourse: s.hospitalCourse || '',
        conditionAtDischarge: s.conditionAtDischarge || '',
        followUp: s.followUp || '',
        instructions: s.instructions || '',
      });
    } catch { /* handled per-call */ }
  }, [admId]);

  useEffect(() => { void load(); }, [load]);

  const savePlan = async () => {
    try {
      await inpatientApi.upsertDischargePlan(admId, planForm);
      toast.success('تم حفظ خطة الخروج');
      void load();
    } catch { toast.error('تعذر حفظ الخطة'); }
  };

  const saveSummary = async () => {
    try {
      if (summary) {
        await inpatientApi.updateDischargeSummary(summary._id, sumForm);
        toast.success('تم تحديث ملخص الخروج');
      } else {
        await inpatientApi.createDischargeSummary({ admission: admId, ...sumForm });
        toast.success('تم إنشاء ملخص الخروج');
      }
      void load();
    } catch { toast.error('تعذر حفظ ملخص الخروج'); }
  };

  const sign = async () => {
    if (!summary) return toast.error('أنشئ ملخص الخروج أولاً');
    try { await inpatientApi.signDischargeSummary(summary._id); toast.success('تم توقيع الملخص'); void load(); } catch { toast.error('تعذر توقيع الملخص'); }
  };

  const discharge = async () => {
    try { await inpatientApi.processDischarge(admId, { disposition: sumForm.dischargeDisposition }); toast.success('تم تنفيذ الخروج'); void load(); } catch (e) {
      const m = (e as { response?: { data?: { message?: string } } }).response?.data?.message;
      toast.error(m || 'تعذر تنفيذ الخروج');
    }
  };

  const selected = admissions.find((a) => a._id === admId);

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="pt-4">
          <Select
            label="اختر حالة التنويم"
            value={admId}
            onChange={(e) => setAdmId(e.target.value)}
            options={[{ value: '', label: '— اختر —' }, ...admissions.map((a) => ({ value: a._id, label: `${a.patient?.name} (${a.bed?.bedNumber} / ${a.ward?.name || '-'})` }))]}
          />
          {selected && <p className="text-xs text-muted-foreground mt-2">{selected.patient?.name} · {selected.patient?.mrn} · {selected.admissionNumber} · الحالة: {selected.status}</p>}
        </CardContent>
      </Card>

      {admId && (
        <>
          {canPlan && (
            <Card>
              <CardHeader><CardTitle className="text-base flex items-center gap-2"><FileHeart className="h-4 w-4 text-primary" /> خطة الخروج</CardTitle></CardHeader>
              <CardContent className="space-y-3">
                <Select label="جاهزية الخروج" value={planForm.dischargeReadiness} onChange={(e) => setPlanForm((p) => ({ ...p, dischargeReadiness: e.target.value }))} options={[
                  { value: 'not_ready', label: 'غير جاهز' },
                  { value: 'planned', label: 'مخطط' },
                  { value: 'ready', label: 'جاهز' },
                ]} />
                <Input label="تعليمات المتابعة" value={planForm.followUpInstructions} onChange={(e) => setPlanForm((p) => ({ ...p, followUpInstructions: e.target.value }))} />
                <div className="flex items-center gap-2">
                  <input
                    id="fu"
                    type="checkbox"
                    checked={planForm.followUpRequired}
                    onChange={(e) => setPlanForm((p) => ({ ...p, followUpRequired: e.target.checked }))}
                    className="h-4 w-4"
                  />
                  <label htmlFor="fu" className="text-sm">متابعة مطلوبة بعد الخروج</label>
                </div>
                <div className="flex justify-end"><Button size="sm" onClick={() => void savePlan()}>حفظ الخطة</Button></div>
                {plan && <p className="text-xs text-muted-foreground">الحالة الحالية: {plan.dischargeReadiness}</p>}
              </CardContent>
            </Card>
          )}

          {canSummary && (
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0">
                <CardTitle className="text-base flex items-center gap-2"><FileHeart className="h-4 w-4 text-primary" /> ملخص الخروج</CardTitle>
                {summary && <Badge variant={summary.status === 'signed' ? 'success' : 'outline'}>{summary.status === 'signed' ? `موقع ${summary.summaryNumber}` : 'مسودة'}</Badge>}
              </CardHeader>
              <CardContent className="space-y-3">
                <Select label="جهة الخروج *" value={sumForm.dischargeDisposition} onChange={(e) => setSumForm((f) => ({ ...f, dischargeDisposition: e.target.value }))} options={[
                  { value: 'home', label: 'المنزل' },
                  { value: 'transfer_to_hospital', label: 'نقل لمستشفى' },
                  { value: 'transfer_to_icu', label: 'نقل لعناية مركزة' },
                  { value: 'against_medical_advice', label: 'خروج ضد التوصية' },
                  { value: 'deceased', label: 'وفاة' },
                  { value: 'other', label: 'أخرى' },
                ]} />
                <Input label="تشخيص الدخول" value={sumForm.admissionDiagnosis} onChange={(e) => setSumForm((f) => ({ ...f, admissionDiagnosis: e.target.value }))} />
                <Input label="تشخيص الخروج" value={sumForm.dischargeDiagnosis} onChange={(e) => setSumForm((f) => ({ ...f, dischargeDiagnosis: e.target.value }))} />
                <Input label="مسار المرض بالمستشفى" value={sumForm.hospitalCourse} onChange={(e) => setSumForm((f) => ({ ...f, hospitalCourse: e.target.value }))} />
                <Input label="الحالة عند الخروج" value={sumForm.conditionAtDischarge} onChange={(e) => setSumForm((f) => ({ ...f, conditionAtDischarge: e.target.value }))} />
                <Input label="المتابعة" value={sumForm.followUp} onChange={(e) => setSumForm((f) => ({ ...f, followUp: e.target.value }))} />
                <Input label="التعليمات" value={sumForm.instructions} onChange={(e) => setSumForm((f) => ({ ...f, instructions: e.target.value }))} />
                <div className="flex flex-wrap justify-end gap-2">
                  <Button size="sm" variant="outline" onClick={() => void saveSummary()} disabled={!!summary && summary.status === 'signed'}>
                    {summary ? 'تحديث الملخص' : 'إنشاء الملخص'}
                  </Button>
                  {summary && summary.status === 'draft' && (
                    <Button size="sm" variant="success" onClick={() => void sign()}>توقيع الملخص</Button>
                  )}
                  {canPlan && summary?.status === 'signed' && (
                    <Button size="sm" variant="destructive" onClick={() => void discharge()}><LogOut className="h-4 w-4 ml-1" /> تنفيذ الخروج</Button>
                  )}
                </div>
              </CardContent>
            </Card>
          )}
        </>
      )}
    </div>
  );
}
