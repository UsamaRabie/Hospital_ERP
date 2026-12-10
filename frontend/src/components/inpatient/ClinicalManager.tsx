'use client';
import { DATE_LOCALE } from '@/lib/format';

import { useCallback, useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Modal } from '@/components/ui/modal';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import Pagination, { PaginationState } from '@/components/shared/Pagination';
import { inpatientApi, medicationApi } from '@/lib/api';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';
import { useAppSelector } from '@/hooks/redux';
import toast from 'react-hot-toast';
import { Activity, PlusCircle, PenLine, HeartPulse, Pill } from 'lucide-react';

type Tab = 'encounters' | 'notes' | 'vitals' | 'meds';

interface AdmissionOpt { _id: string; admissionNumber?: string; patient?: { name: string; mrn?: string }; bed?: { bedNumber: string }; ward?: { name: string }; }

interface EncounterRow { _id: string; encounterNumber?: string; encounterType?: string; status: string; chiefComplaint?: string; assessment?: string; plan?: string; doctor?: { name: string }; encounterDate?: string; }
interface NoteRow { _id: string; subjective?: string; objective?: string; assessment?: string; plan?: string; status: string; doctor?: { name: string }; date?: string; }
interface VitalRow { _id: string; recordedAt?: string; temperature?: number; heartRate?: number; respiratoryRate?: number; bloodPressureSystolic?: number; bloodPressureDiastolic?: number; oxygenSaturation?: number; weight?: number; painScore?: number; notes?: string; }
interface MedRow { _id: string; dose?: string; unit?: string; route?: string; status: string; scheduledAt?: string; medication?: { name?: string; genericName?: string; brandName?: string }; administeredBy?: { name?: string }; }

export default function ClinicalManager() {
  const user = useAppSelector((s) => s.auth.user);
  const canWriteClinical = hasPermission(user?.permissions, PERMISSIONS.INPATIENT_CLINICAL_WRITE);
  const canWriteVitals = hasPermission(user?.permissions, PERMISSIONS.INPATIENT_VITALS_WRITE);
  const canAdminMeds = hasPermission(user?.permissions, PERMISSIONS.INPATIENT_MEDICATION_ADMIN);
  const canViewClinical = hasPermission(user?.permissions, PERMISSIONS.INPATIENT_CLINICAL_VIEW) || hasPermission(user?.permissions, PERMISSIONS.INPATIENT_VIEW);

  const [admissions, setAdmissions] = useState<AdmissionOpt[]>([]);
  const [admId, setAdmId] = useState('');
  const [tab, setTab] = useState<Tab>('encounters');

  useEffect(() => {
    inpatientApi.admissions({ status: 'admitted', limit: 200 })
      .then((r) => setAdmissions(((r.data as { items?: AdmissionOpt[] }).items) || []))
      .catch(() => undefined);
  }, []);

  if (!canViewClinical) {
    return <p className="text-sm text-muted-foreground py-6 text-center">ليست لديك صلاحية للاطلاع على السجل السريري</p>;
  }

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
          {selected && (
            <p className="text-xs text-muted-foreground mt-2">
              {selected.patient?.name} · {selected.patient?.mrn} · {selected.admissionNumber}
            </p>
          )}
        </CardContent>
      </Card>

      {admId && (
        <>
          <div className="flex flex-wrap gap-2">
            {([
              ['encounters', 'الجولات', Activity],
              ['notes', 'الملاحظات', PenLine],
              ['vitals', 'العلامات الحيوية', HeartPulse],
              ['meds', 'الأدوية', Pill],
            ] as [Tab, string, React.ComponentType<{ className?: string }>][]).map(([t, label, Icon]) => (
              <Button key={t} size="sm" variant={tab === t ? 'default' : 'outline'} onClick={() => setTab(t)}>
                <Icon className="h-4 w-4 ml-1" /> {label}
              </Button>
            ))}
          </div>

          {tab === 'encounters' && <EncountersPanel admissionId={admId} canWrite={canWriteClinical} />}
          {tab === 'notes' && <NotesPanel admissionId={admId} canWrite={canWriteClinical} />}
          {tab === 'vitals' && <VitalsPanel admissionId={admId} canWrite={canWriteVitals} />}
          {tab === 'meds' && <MedsPanel admissionId={admId} canAdmin={canAdminMeds} />}
        </>
      )}
    </div>
  );
}

function EncountersPanel({ admissionId, canWrite }: { admissionId: string; canWrite: boolean }) {
  const [rows, setRows] = useState<EncounterRow[]>([]);
  const [pageState, setPageState] = useState<PaginationState>({ page: 1, pages: 1, total: 0 });
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ encounterType: 'round', chiefComplaint: '', assessment: '', plan: '' });

  const load = useCallback(async () => {
    try {
      const res = await inpatientApi.encounters({ admissionId, page: pageState.page, limit: 20 });
      const d = res.data as { items?: EncounterRow[]; pagination?: PaginationState };
      setRows(d.items || []);
      if (d.pagination) setPageState(d.pagination);
    } catch { toast.error('تعذر تحميل الجولات'); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [admissionId, pageState.page]);

  useEffect(() => { void load(); }, [load]);

  const submit = async () => {
    try {
      await inpatientApi.createEncounter({ admission: admissionId, encounterType: form.encounterType, chiefComplaint: form.chiefComplaint || undefined, assessment: form.assessment || undefined, plan: form.plan || undefined });
      toast.success('تم تسجيل الجولة');
      setOpen(false);
      setForm({ encounterType: 'round', chiefComplaint: '', assessment: '', plan: '' });
      void load();
    } catch { toast.error('تعذر تسجيل الجولة'); }
  };

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0">
        <CardTitle className="text-base flex items-center gap-2"><Activity className="h-4 w-4 text-primary" /> الجولات</CardTitle>
        {canWrite && <Button size="sm" onClick={() => setOpen(true)}><PlusCircle className="h-4 w-4 ml-1" /> جولة</Button>}
      </CardHeader>
      <CardContent>
        <div className="space-y-3">
          {rows.length === 0 ? (
            <p className="py-6 text-center text-muted-foreground">لا توجد جولات</p>
          ) : rows.map((r) => (
            <div key={r._id} className="rounded-lg border border-border/60 p-3">
              <div className="flex items-center justify-between mb-1">
                <p className="font-medium text-sm">{r.encounterType} — {r.doctor?.name}</p>
                <Badge variant={r.status === 'finalized' ? 'success' : 'outline'}>{r.status === 'finalized' ? 'مؤكدة' : 'مسودة'}</Badge>
              </div>
              <p className="text-xs text-muted-foreground">{r.encounterDate ? new Date(r.encounterDate).toLocaleString(DATE_LOCALE) : ''}</p>
              {r.chiefComplaint && <p className="text-sm mt-1"><b>الشكوى:</b> {r.chiefComplaint}</p>}
              {r.assessment && <p className="text-sm"><b>التشخيص:</b> {r.assessment}</p>}
              {r.plan && <p className="text-sm"><b>الخطة:</b> {r.plan}</p>}
            </div>
          ))}
        </div>
        <Pagination {...pageState} onChange={(page) => setPageState((p) => ({ ...p, page }))} label="جولة" />
      </CardContent>

      <Modal isOpen={open} onClose={() => setOpen(false)} title="تسجيل جولة">
        <div className="space-y-3">
          <Select label="نوع الجولة" value={form.encounterType} onChange={(e) => setForm({ ...form, encounterType: e.target.value })} options={[
            { value: 'round', label: 'جولة' },
            { value: 'consultation', label: 'استشارة' },
            { value: 'progress_note', label: 'ملاحظة تقدم' },
            { value: 'procedure', label: 'إجراء' },
            { value: 'other', label: 'أخرى' },
          ]} />
          <Input label="الشكوى الرئيسية" value={form.chiefComplaint} onChange={(e) => setForm({ ...form, chiefComplaint: e.target.value })} />
          <Input label="التشخيص/التقييم" value={form.assessment} onChange={(e) => setForm({ ...form, assessment: e.target.value })} />
          <Input label="الخطة" value={form.plan} onChange={(e) => setForm({ ...form, plan: e.target.value })} />
          <div className="flex justify-end gap-2 mt-4">
            <Button variant="outline" onClick={() => setOpen(false)}>إلغاء</Button>
            <Button onClick={() => void submit()}>حفظ</Button>
          </div>
        </div>
      </Modal>
    </Card>
  );
}

function NotesPanel({ admissionId, canWrite }: { admissionId: string; canWrite: boolean }) {
  const [rows, setRows] = useState<NoteRow[]>([]);
  const [pageState, setPageState] = useState<PaginationState>({ page: 1, pages: 1, total: 0 });
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ subjective: '', objective: '', assessment: '', plan: '' });

  const load = useCallback(async () => {
    try {
      const res = await inpatientApi.progressNotes({ admissionId, page: pageState.page, limit: 20 });
      const d = res.data as { items?: NoteRow[]; pagination?: PaginationState };
      setRows(d.items || []);
      if (d.pagination) setPageState(d.pagination);
    } catch { toast.error('تعذر تحميل الملاحظات'); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [admissionId, pageState.page]);

  useEffect(() => { void load(); }, [load]);

  const submit = async () => {
    try {
      await inpatientApi.createProgressNote({ admission: admissionId, subjective: form.subjective || undefined, objective: form.objective || undefined, assessment: form.assessment || undefined, plan: form.plan || undefined });
      toast.success('تمت إضافة الملاحظة');
      setOpen(false);
      setForm({ subjective: '', objective: '', assessment: '', plan: '' });
      void load();
    } catch { toast.error('تعذر إضافة الملاحظة'); }
  };

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0">
        <CardTitle className="text-base flex items-center gap-2"><PenLine className="h-4 w-4 text-primary" /> الملاحظات التقدمية</CardTitle>
        {canWrite && <Button size="sm" onClick={() => setOpen(true)}><PlusCircle className="h-4 w-4 ml-1" /> ملاحظة</Button>}
      </CardHeader>
      <CardContent>
        <div className="space-y-3">
          {rows.length === 0 ? (
            <p className="py-6 text-center text-muted-foreground">لا توجد ملاحظات</p>
          ) : rows.map((r) => (
            <div key={r._id} className="rounded-lg border border-border/60 p-3">
              <div className="flex items-center justify-between mb-1">
                <p className="text-xs text-muted-foreground">{r.doctor?.name} — {r.date ? new Date(r.date).toLocaleString(DATE_LOCALE) : ''}</p>
                <Badge variant={r.status === 'finalized' ? 'success' : 'outline'}>{r.status === 'finalized' ? 'مؤكدة' : 'مسودة'}</Badge>
              </div>
              {r.subjective && <p className="text-sm"><b>ذاتي:</b> {r.subjective}</p>}
              {r.objective && <p className="text-sm"><b>موضوعي:</b> {r.objective}</p>}
              {r.assessment && <p className="text-sm"><b>تقييم:</b> {r.assessment}</p>}
              {r.plan && <p className="text-sm"><b>خطة:</b> {r.plan}</p>}
            </div>
          ))}
        </div>
        <Pagination {...pageState} onChange={(page) => setPageState((p) => ({ ...p, page }))} label="ملاحظة" />
      </CardContent>

      <Modal isOpen={open} onClose={() => setOpen(false)} title="ملاحظة تقدمية">
        <div className="space-y-3">
          <Input label="ذاتي (Subjective)" value={form.subjective} onChange={(e) => setForm({ ...form, subjective: e.target.value })} />
          <Input label="موضوعي (Objective)" value={form.objective} onChange={(e) => setForm({ ...form, objective: e.target.value })} />
          <Input label="تقييم (Assessment)" value={form.assessment} onChange={(e) => setForm({ ...form, assessment: e.target.value })} />
          <Input label="خطة (Plan)" value={form.plan} onChange={(e) => setForm({ ...form, plan: e.target.value })} />
          <div className="flex justify-end gap-2 mt-4">
            <Button variant="outline" onClick={() => setOpen(false)}>إلغاء</Button>
            <Button onClick={() => void submit()}>حفظ</Button>
          </div>
        </div>
      </Modal>
    </Card>
  );
}

function VitalsPanel({ admissionId, canWrite }: { admissionId: string; canWrite: boolean }) {
  const [rows, setRows] = useState<VitalRow[]>([]);
  const [pageState, setPageState] = useState<PaginationState>({ page: 1, pages: 1, total: 0 });
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    try {
      const res = await inpatientApi.vitals({ admissionId, page: pageState.page, limit: 20 });
      const d = res.data as { items?: VitalRow[]; pagination?: PaginationState };
      setRows(d.items || []);
      if (d.pagination) setPageState(d.pagination);
    } catch { toast.error('تعذر تحميل العلامات الحيوية'); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [admissionId, pageState.page]);

  useEffect(() => { void load(); }, [load]);

  const submit = async () => {
    const payload: Record<string, unknown> = { admission: admissionId };
    for (const k of ['temperature', 'heartRate', 'respiratoryRate', 'bloodPressureSystolic', 'bloodPressureDiastolic', 'oxygenSaturation', 'weight', 'painScore']) {
      const v = form[k];
      if (v !== undefined && v !== '') payload[k] = Number(v);
    }
    try {
      await inpatientApi.recordVital(payload);
      toast.success('تم تسجيل العلامات الحيوية');
      setOpen(false);
      setForm({});
      void load();
    } catch { toast.error('تعذر تسجيل العلامات الحيوية'); }
  };

  const f = (k: string) => form[k] ?? '';
  const s = (k: string) => (v: string) => setForm((p) => ({ ...p, [k]: v }));

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0">
        <CardTitle className="text-base flex items-center gap-2"><HeartPulse className="h-4 w-4 text-primary" /> العلامات الحيوية</CardTitle>
        {canWrite && <Button size="sm" onClick={() => setOpen(true)}><PlusCircle className="h-4 w-4 ml-1" /> تسجيل</Button>}
      </CardHeader>
      <CardContent>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-right text-muted-foreground border-b">
                <th className="py-2 px-2">الوقت</th>
                <th className="py-2 px-2">حرارة</th>
                <th className="py-2 px-2">نبض</th>
                <th className="py-2 px-2">تنفس</th>
                <th className="py-2 px-2">ضغط</th>
                <th className="py-2 px-2">أكسجين</th>
                <th className="py-2 px-2">وزن</th>
                <th className="py-2 px-2">ألم</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr><td colSpan={8} className="py-6 text-center text-muted-foreground">لا توجد قراءات</td></tr>
              ) : rows.map((r) => (
                <tr key={r._id} className="border-b last:border-0">
                  <td className="py-2 px-2 font-mono text-xs">{r.recordedAt ? new Date(r.recordedAt).toLocaleString(DATE_LOCALE) : ''}</td>
                  <td className="py-2 px-2">{r.temperature ?? '-'}</td>
                  <td className="py-2 px-2">{r.heartRate ?? '-'}</td>
                  <td className="py-2 px-2">{r.respiratoryRate ?? '-'}</td>
                  <td className="py-2 px-2">{r.bloodPressureSystolic ? `${r.bloodPressureSystolic}/${r.bloodPressureDiastolic ?? ''}` : '-'}</td>
                  <td className="py-2 px-2">{r.oxygenSaturation ?? '-'}</td>
                  <td className="py-2 px-2">{r.weight ?? '-'}</td>
                  <td className="py-2 px-2">{r.painScore ?? '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Pagination {...pageState} onChange={(page) => setPageState((p) => ({ ...p, page }))} label="قراءة" />
      </CardContent>

      <Modal isOpen={open} onClose={() => setOpen(false)} title="تسجيل علامات حيوية">
        <div className="grid grid-cols-2 gap-3">
          <Input label="الحرارة °C" type="number" value={f('temperature')} onChange={(e) => s('temperature')(e.target.value)} />
          <Input label="النبض /د" type="number" value={f('heartRate')} onChange={(e) => s('heartRate')(e.target.value)} />
          <Input label="التنفس /د" type="number" value={f('respiratoryRate')} onChange={(e) => s('respiratoryRate')(e.target.value)} />
          <Input label="الأكسجين %" type="number" value={f('oxygenSaturation')} onChange={(e) => s('oxygenSaturation')(e.target.value)} />
          <Input label="الضغط الانقباضي" type="number" value={f('bloodPressureSystolic')} onChange={(e) => s('bloodPressureSystolic')(e.target.value)} />
          <Input label="الضغط الانبساطي" type="number" value={f('bloodPressureDiastolic')} onChange={(e) => s('bloodPressureDiastolic')(e.target.value)} />
          <Input label="الوزن كغ" type="number" value={f('weight')} onChange={(e) => s('weight')(e.target.value)} />
          <Input label="مقياس الألم (0-10)" type="number" value={f('painScore')} onChange={(e) => s('painScore')(e.target.value)} />
        </div>
        <div className="flex justify-end gap-2 mt-4">
          <Button variant="outline" onClick={() => setOpen(false)}>إلغاء</Button>
          <Button onClick={() => void submit()}>حفظ</Button>
        </div>
      </Modal>
    </Card>
  );
}

function MedsPanel({ admissionId, canAdmin }: { admissionId: string; canAdmin: boolean }) {
  const [rows, setRows] = useState<MedRow[]>([]);
  const [pageState, setPageState] = useState<PaginationState>({ page: 1, pages: 1, total: 0 });
  const [open, setOpen] = useState(false);
  const [meds, setMeds] = useState<Array<{ _id: string; genericName?: string; brandName?: string }>>([]);
  const [form, setForm] = useState({ medication: '', dose: '', unit: '', route: 'PO', scheduledAt: '' });

  const load = useCallback(async () => {
    try {
      const res = await inpatientApi.medAdministrations({ admissionId, page: pageState.page, limit: 20 });
      const d = res.data as { items?: MedRow[]; pagination?: PaginationState };
      setRows(d.items || []);
      if (d.pagination) setPageState(d.pagination);
    } catch { toast.error('تعذر تحميل الأدوية'); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [admissionId, pageState.page]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    if (open) medicationApi.list({ limit: 200 }).then((r) => setMeds(((r.data as { medications?: Array<{ _id: string; genericName?: string; brandName?: string }> }).medications) || [])).catch(() => undefined);
  }, [open]);

  const submit = async () => {
    if (!form.medication || !form.dose.trim()) return toast.error('الدواء والجرعة مطلوبان');
    try {
      await inpatientApi.scheduleMedication({ admission: admissionId, medication: form.medication, dose: form.dose, unit: form.unit || undefined, route: form.route, scheduledAt: form.scheduledAt || undefined });
      toast.success('تم جدولة الجرعة');
      setOpen(false);
      setForm({ medication: '', dose: '', unit: '', route: 'PO', scheduledAt: '' });
      void load();
    } catch { toast.error('تعذر جدولة الجرعة'); }
  };

  const act = async (fn: () => Promise<unknown>, ok: string) => {
    try { await fn(); toast.success(ok); void load(); } catch { toast.error('تعذر تنفيذ العملية'); }
  };

  const medName = (m: MedRow) => m.medication?.brandName || m.medication?.genericName || m.medication?.name || '-';
  const statusMeta: Record<string, { label: string; variant: 'default' | 'destructive' | 'success' | 'outline' }> = {
    scheduled: { label: 'مجدد', variant: 'outline' },
    administered: { label: 'أُعطي', variant: 'success' },
    missed: { label: 'فاتت', variant: 'destructive' },
    held: { label: 'معلقة', variant: 'outline' },
    cancelled: { label: 'ملغاة', variant: 'destructive' },
  };

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0">
        <CardTitle className="text-base flex items-center gap-2"><Pill className="h-4 w-4 text-primary" /> جدولة وإعطاء الأدوية</CardTitle>
        {canAdmin && <Button size="sm" onClick={() => setOpen(true)}><PlusCircle className="h-4 w-4 ml-1" /> جدولة</Button>}
      </CardHeader>
      <CardContent>
        <div className="space-y-3">
          {rows.length === 0 ? (
            <p className="py-6 text-center text-muted-foreground">لا توجد جرعات مجدولة</p>
          ) : rows.map((r) => {
            const m = statusMeta[r.status] || { label: r.status, variant: 'outline' as const };
            return (
              <div key={r._id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/60 p-3">
                <div>
                  <p className="font-medium text-sm">{medName(r)} — {r.dose}{r.unit ? ` ${r.unit}` : ''} ({r.route})</p>
                  <p className="text-xs text-muted-foreground">{r.scheduledAt ? new Date(r.scheduledAt).toLocaleString(DATE_LOCALE) : ''} {r.administeredBy?.name ? `· أعطاه ${r.administeredBy.name}` : ''}</p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant={m.variant}>{m.label}</Badge>
                  {canAdmin && r.status === 'scheduled' && (
                    <>
                      <Button size="sm" variant="success" onClick={() => void act(() => inpatientApi.administerMedication(r._id), 'تم إعطاء الجرعة')}>أعطِ</Button>
                      <Button size="sm" variant="outline" onClick={() => void act(() => inpatientApi.updateMedicationStatus(r._id, 'missed'), 'تم تعليمها كفاتتة')}>فاتت</Button>
                      <Button size="sm" variant="destructive" onClick={() => void act(() => inpatientApi.updateMedicationStatus(r._id, 'cancelled'), 'تم إلغاء الجرعة')}>إلغاء</Button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
        <Pagination {...pageState} onChange={(page) => setPageState((p) => ({ ...p, page }))} label="جرعة" />
      </CardContent>

      <Modal isOpen={open} onClose={() => setOpen(false)} title="جدولة جرعة دواء">
        <div className="space-y-3">
          <Select
            label="الدواء *"
            value={form.medication}
            onChange={(e) => setForm((f) => ({ ...f, medication: e.target.value }))}
            options={meds.map((x) => ({ value: x._id, label: `${x.genericName || ''}${x.brandName ? ` (${x.brandName})` : ''}` }))}
          />
          <div className="grid grid-cols-2 gap-3">
            <Input label="الجرعة *" value={form.dose} onChange={(e) => setForm((f) => ({ ...f, dose: e.target.value }))} />
            <Input label="الوحدة" value={form.unit} onChange={(e) => setForm((f) => ({ ...f, unit: e.target.value }))} />
            <Select label="الطريق" value={form.route} onChange={(e) => setForm((f) => ({ ...f, route: e.target.value }))} options={[
              { value: 'PO', label: 'فموي' }, { value: 'IV', label: 'وريدي' }, { value: 'IM', label: 'عضلي' },
              { value: 'SC', label: 'تحت الجلد' }, { value: 'SL', label: 'تحت اللسان' }, { value: 'TOPICAL', label: 'موضعي' },
              { value: 'INHALED', label: 'استنشاق' }, { value: 'RECTAL', label: 'شرجي' }, { value: 'OTHER', label: 'أخرى' },
            ]} />
            <Input label="موعد الجرعة" type="datetime-local" value={form.scheduledAt} onChange={(e) => setForm((f) => ({ ...f, scheduledAt: e.target.value }))} />
          </div>
          <div className="flex justify-end gap-2 mt-4">
            <Button variant="outline" onClick={() => setOpen(false)}>إلغاء</Button>
            <Button onClick={() => void submit()}>جدولة</Button>
          </div>
        </div>
      </Modal>
    </Card>
  );
}
