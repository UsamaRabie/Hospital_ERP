'use client';

import { useCallback, useEffect, useState } from 'react';
import { Modal } from '@/components/ui/modal';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { inpatientApi, patientsAdminApi, doctorApi, hospitalApi } from '@/lib/api';
import toast from 'react-hot-toast';
import { Search } from 'lucide-react';

interface BedOption { id: string; bedNumber: string; bedType?: string; }
interface WardBoard { id: string; name: string; wardCode: string; stats: { availableBeds: number }; rooms: Array<{ id: string; roomNumber: string; beds: BedOption[] }>; }

interface Props {
  open: boolean;
  onClose: () => void;
  onDone: () => void;
  requestId?: string;
  branchId?: string;
}

const empty = { patient: '', bed: '', branch: '', admissionType: 'planned', priority: 'routine', admittingDoctor: '', attendingDoctor: '', admissionReason: '' };

export default function AdmitModal({ open, onClose, onDone, requestId, branchId }: Props) {
  const [form, setForm] = useState({ ...empty });
  const [patientQuery, setPatientQuery] = useState('');
  const [patients, setPatients] = useState<Array<{ _id: string; name: string; mrn?: string }>>([]);
  const [branches, setBranches] = useState<Array<{ _id: string; name: string }>>([]);
  const [doctors, setDoctors] = useState<Array<{ _id: string; name: string; specialty?: string }>>([]);
  const [board, setBoard] = useState<WardBoard[]>([]);
  const [wards, setWards] = useState<Array<{ _id: string; name: string }>>([]);
  const [wardId, setWardId] = useState('');

  useEffect(() => {
    if (!open) return;
    setForm({
      ...empty,
      branch: branchId || '',
      patient: '',
      bed: '',
      admittingDoctor: '',
      attendingDoctor: '',
      admissionReason: '',
    });
    setPatientQuery('');
    setPatients([]);
    setWardId('');
    hospitalApi.getBranches()
      .then((r) => setBranches(((r.data as { branches?: Array<{ _id: string; name: string }> }).branches) || []))
      .catch(() => undefined);
    doctorApi.getAll({ limit: 200 })
      .then((r) => setDoctors(((r.data as { doctors?: Array<{ _id: string; name: string; specialty?: string }> }).doctors) || []))
      .catch(() => undefined);
    inpatientApi.wards({ limit: 100 })
      .then((r) => setWards(((r.data as { items?: Array<{ _id: string; name: string }> }).items) || []))
      .catch(() => undefined);
    void loadBoard(branchId || '');
  }, [open, branchId]);

  const loadBoard = useCallback(async (b: string) => {
    try {
      const res = await inpatientApi.availability({ branchId: b || undefined });
      setBoard(res.data as WardBoard[]);
    } catch {
      setBoard([]);
    }
  }, []);

  useEffect(() => {
    if (open) void loadBoard(form.branch);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.branch, open]);

  const searchPatients = useCallback(async (q: string) => {
    if (!q.trim()) { setPatients([]); return; }
    try {
      const res = await patientsAdminApi.search(q, 1, 8);
      setPatients(((res.data as { patients?: Array<{ _id: string; name: string; mrn?: string }> }).patients) || []);
    } catch {
      setPatients([]);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => void searchPatients(patientQuery), 300);
    return () => clearTimeout(t);
  }, [patientQuery, open, searchPatients]);

  const beds: BedOption[] = wardId
    ? (board.find((w) => w.id === wardId)?.rooms.flatMap((r) => r.beds) || [])
    : board.flatMap((w) => w.rooms.flatMap((r) => r.beds));

  const submit = async () => {
    if (!form.patient) return toast.error('اختر المريض');
    if (!form.branch) return toast.error('اختر الفرع');
    if (!form.bed) return toast.error('اختر السرير');
    if (form.admissionReason.trim().length < 3) return toast.error('سبب التنويم مطلوب');
    try {
      await inpatientApi.admit({
        patient: form.patient,
        branch: form.branch,
        bed: form.bed,
        admissionReason: form.admissionReason,
        admissionRequest: requestId || undefined,
        admissionType: form.admissionType || undefined,
        priority: form.priority || undefined,
        admittingDoctor: form.admittingDoctor || undefined,
        attendingDoctor: form.attendingDoctor || undefined,
      });
      toast.success('تم تنويم المريض بنجاح');
      onClose();
      onDone();
    } catch (e) {
      const msg = (e as { response?: { data?: { message?: string } } }).response?.data?.message;
      toast.error(msg || 'تعذر إجراء التنويم');
    }
  };

  return (
    <Modal isOpen={open} onClose={onClose} title="تنويم جديد" size="lg">
      <div className="space-y-3">
        <div>
          <label className="text-sm font-medium mb-1 block">بحث عن مريض *</label>
          <div className="relative">
            <Search className="absolute right-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input value={patientQuery} onChange={(e) => setPatientQuery(e.target.value)} placeholder="اسم المريض..." className="pr-8" />
          </div>
          {patients.length > 0 && (
            <div className="mt-1 max-h-36 overflow-y-auto rounded-lg border border-border/60">
              {patients.map((p) => (
                <button
                  key={p._id}
                  type="button"
                  onClick={() => { setForm((f) => ({ ...f, patient: p._id })); setPatientQuery(`${p.name} ${p.mrn || ''}`); setPatients([]); }}
                  className="w-full text-right px-3 py-2 text-sm hover:bg-muted/50"
                >
                  {p.name} <span className="font-mono text-xs text-muted-foreground">{p.mrn}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <Select
          label="الفرع *"
          value={form.branch}
          onChange={(e) => { setForm((f) => ({ ...f, branch: e.target.value, bed: '' })); setWardId(''); }}
          options={branches.map((b) => ({ value: b._id, label: b.name }))}
        />

        <Select
          label="الجناح"
          value={wardId}
          onChange={(e) => { setWardId(e.target.value); setForm((f) => ({ ...f, bed: '' })); }}
          options={[{ value: '', label: 'جميع الأجنحة' }, ...wards.map((w) => ({ value: w._id, label: w.name }))]}
        />

        <Select
          label="السرير *"
          value={form.bed}
          onChange={(e) => setForm((f) => ({ ...f, bed: e.target.value }))}
          options={beds.map((b) => ({ value: b.id, label: `${b.bedNumber}${b.bedType ? ` (${b.bedType})` : ''}` }))}
        />

        <div className="grid grid-cols-2 gap-3">
          <Select
            label="نوع التنويم"
            value={form.admissionType}
            onChange={(e) => setForm((f) => ({ ...f, admissionType: e.target.value }))}
            options={[
              { value: 'planned', label: 'مخطط' },
              { value: 'emergency', label: 'طوارئ' },
              { value: 'transfer', label: 'تحويل' },
            ]}
          />
          <Select
            label="الأولوية"
            value={form.priority}
            onChange={(e) => setForm((f) => ({ ...f, priority: e.target.value }))}
            options={[
              { value: 'routine', label: 'روتيني' },
              { value: 'urgent', label: 'عاجل' },
              { value: 'emergency', label: 'طارئ' },
            ]}
          />
          <Select
            label="الطبيب المشرف"
            value={form.admittingDoctor}
            onChange={(e) => setForm((f) => ({ ...f, admittingDoctor: e.target.value }))}
            options={[{ value: '', label: 'بدون' }, ...doctors.map((d) => ({ value: d._id, label: d.name }))]}
          />
          <Select
            label="الطبيب المعالج"
            value={form.attendingDoctor}
            onChange={(e) => setForm((f) => ({ ...f, attendingDoctor: e.target.value }))}
            options={[{ value: '', label: 'بدون' }, ...doctors.map((d) => ({ value: d._id, label: d.name }))]}
          />
        </div>

        <Input label="سبب التنويم *" value={form.admissionReason} onChange={(e) => setForm((f) => ({ ...f, admissionReason: e.target.value }))} />

        <div className="flex justify-end gap-2 mt-4">
          <Button variant="outline" onClick={onClose}>إلغاء</Button>
          <Button onClick={() => void submit()}>تنويم</Button>
        </div>
      </div>
    </Modal>
  );
}
