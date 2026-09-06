'use client';

import { useCallback, useEffect, useState } from 'react';
import { DashboardLayout } from '@/components/shared/DashboardLayout';
import OrdersQueueBoard from '@/components/diagnostics/OrdersQueueBoard';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Modal } from '@/components/ui/modal';
import { diagnosticsApi, catalogApi, patientsAdminApi } from '@/lib/api';
import toast from 'react-hot-toast';
import { Stethoscope, Plus } from 'lucide-react';

interface PatientHit { _id: string; name?: string; mrn?: string; phone?: string }
interface CatalogHit { _id: string; code: string; name: string }

export default function DoctorDiagnosticsPage() {
  const [open, setOpen] = useState(false);
  const [domain, setDomain] = useState<'lab' | 'radiology'>('lab');
  const [priority, setPriority] = useState('routine');
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<PatientHit[]>([]);
  const [patient, setPatient] = useState<PatientHit | null>(null);
  const [catalog, setCatalog] = useState<CatalogHit[]>([]);
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [bodyPart, setBodyPart] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const searchPatients = () => {
    if (!q.trim()) return;
    patientsAdminApi.search(q.trim(), 1, 8)
      .then((res) => setHits(res.data.patients || res.data || []))
      .catch(() => toast.error('تعذر البحث عن المرضى'));
  };

  const openDialog = (d: 'lab' | 'radiology') => {
    setDomain(d);
    setOpen(true);
    setPatient(null);
    setHits([]);
    setQ('');
    setSelected({});
    catalogApi.list({ category: d === 'lab' ? 'lab' : 'imaging' })
      .then((res) => setCatalog(res.data.services || res.data.catalog || []))
      .catch(() => toast.error('تعذر تحميل قائمة الفحوصات'));
  };

  const submit = async () => {
    const items = Object.keys(selected).filter((k) => selected[k]).map((serviceId) => ({
      serviceId,
      ...(domain === 'radiology' && bodyPart ? { bodyPart } : {}),
    }));
    if (!patient) return toast.error('اختر المريض أولاً');
    if (!items.length) return toast.error('اختر فحصاً واحداً على الأقل');
    setSubmitting(true);
    try {
      await diagnosticsApi.create({ domain, patientId: patient._id, priority, items });
      toast.success('تم إنشاء الطلب');
      setOpen(false);
      window.location.reload();
    } catch {
      /* interceptor */
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <DashboardLayout allowedRoles={['doctor']}>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold flex items-center gap-2"><Stethoscope className="h-6 w-6 text-primary" /> طلبات الفحوصات</h1>
            <p className="text-muted-foreground mt-1 text-sm">اطلب تحاليل وأشعة لمريضك وتابع نتائجها</p>
          </div>
          <div className="flex gap-2">
            <Button onClick={() => openDialog('lab')}><Plus className="h-4 w-4" /> طلب تحليل</Button>
            <Button variant="outline" onClick={() => openDialog('radiology')}><Plus className="h-4 w-4" /> طلب أشعة</Button>
          </div>
        </div>

        <OrdersQueueBoard domain="all" basePath="/doctor/diagnostics" />

        <Modal isOpen={open} onClose={() => setOpen(false)} title={domain === 'lab' ? 'طلب تحليل مخبري' : 'طلب أشعة'}>
          <div className="space-y-4">
            {!patient && (
              <div className="space-y-2">
                <label className="text-xs text-muted-foreground">ابحث عن المريض بالاسم أو رقم الملف</label>
                <div className="flex gap-2">
                  <Input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && searchPatients()} placeholder="اسم المريض..." />
                  <Button variant="outline" onClick={searchPatients}>بحث</Button>
                </div>
                <ul className="rounded-md border divide-y text-sm max-h-40 overflow-y-auto">
                  {hits.map((p) => (
                    <li key={p._id}>
                      <button className="w-full text-right p-2 hover:bg-muted" onClick={() => setPatient(p)}>
                        {p.name || '—'} {p.mrn && <span className="font-mono text-xs text-muted-foreground">({p.mrn})</span>}
                      </button>
                    </li>
                  ))}
                  {q && !hits.length && <li className="p-2 text-muted-foreground">لا نتائج</li>}
                </ul>
              </div>
            )}
            {patient && (
              <p className="text-sm bg-muted rounded-md p-2">المريض: <b>{patient.name}</b></p>
            )}

            <div className="space-y-2 max-h-52 overflow-y-auto rounded-md border p-2">
              {catalog.map((s) => (
                <label key={s._id} className="flex items-center gap-2 text-sm cursor-pointer">
                  <input
                    type="checkbox"
                    checked={!!selected[s._id]}
                    onChange={(e) => setSelected({ ...selected, [s._id]: e.target.checked })}
                  />
                  {s.name} <span className="font-mono text-xs text-muted-foreground">{s.code}</span>
                </label>
              ))}
              {!catalog.length && <p className="text-sm text-muted-foreground p-2">لا توجد فحوصات في هذا القسم</p>}
            </div>

            {domain === 'radiology' && (
              <Input value={bodyPart} onChange={(e) => setBodyPart(e.target.value)} placeholder="منطقة الجسم (مثال: صدر)" />
            )}

            <div className="flex items-center gap-2">
              {[['routine', 'عادية'], ['urgent', 'عاجلة'], ['stat', 'فورية']].map(([v, l]) => (
                <button key={v} onClick={() => setPriority(v)}
                  className={`px-3 py-1.5 rounded-full text-sm ${priority === v ? 'bg-primary text-primary-foreground' : 'bg-muted'}`}>
                  {l}
                </button>
              ))}
            </div>

            <Button className="w-full" disabled={submitting} onClick={submit}>إرسال الطلب</Button>
          </div>
        </Modal>
      </div>
    </DashboardLayout>
  );
}
