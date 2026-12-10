'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { DashboardLayout } from '@/components/shared/DashboardLayout';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Modal } from '@/components/ui/modal';
import { Input } from '@/components/ui/input';
import { visitApi, prescriptionApi, appointmentApi } from '@/lib/api';
import ErrorState from '@/components/shared/ErrorState';
import type { IPrescription } from '@/types';
import toast from 'react-hot-toast';
import { ClipboardList, Stethoscope, Pill, PlayCircle, ArrowLeftCircle } from 'lucide-react';

interface QueueEntry {
  _id: string;
  position: number;
  startTime: string;
  endTime: string;
  status: string;
  reason?: string;
  familyMemberName?: string;
  activeVisitId?: string | null;
  patient: {
    _id: string;
    name?: string;
    phone?: string;
    dateOfBirth?: string;
    gender?: string;
    bloodGroup?: string;
    allergies?: string[];
    mrn?: string;
  } | null;
}

const statusLabels: Record<string, { label: string; variant: 'secondary' | 'default' | 'destructive' | 'outline' }> = {
  pending: { label: 'بانتظار الاعتماد', variant: 'outline' },
  confirmed: { label: 'مؤكد', variant: 'secondary' },
  checked_in: { label: 'تم تسجيل الحضور', variant: 'default' },
  in_consultation: { label: 'قيد الكشف', variant: 'default' },
};

export default function ConsultationQueuePage() {
  const router = useRouter();
  const [queue, setQueue] = useState<QueueEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [visitModal, setVisitModal] = useState<QueueEntry | null>(null);
  const [rxModal, setRxModal] = useState<QueueEntry | null>(null);
  const [saving, setSaving] = useState(false);

  /* visit form — only the complaint is captured here; the rest lives in the workspace */
  const [chiefComplaint, setChiefComplaint] = useState('');

  /* prescription form */
  const [rxItems, setRxItems] = useState([{ medication: '', dosage: '', frequency: '', duration: '', instructions: '' }]);
  const [rxNotes, setRxNotes] = useState('');

  const loadQueue = useCallback(() => {
    setLoading(true);
    setError(null);
    visitApi.getQueue()
      .then((res) => setQueue(res.data.queue))
      .catch((e) => setError(typeof e === 'string' ? e : e?.message || 'تعذر الاتصال بالخادم'))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    loadQueue();
    const interval = setInterval(loadQueue, 60000); // refresh every minute
    return () => clearInterval(interval);
  }, [loadQueue]);

  const openVisit = (entry: QueueEntry) => {
    setChiefComplaint(entry.reason || '');
    setVisitModal(entry);
  };

  const saveVisit = async () => {
    if (!visitModal) return;
    setSaving(true);
    try {
      const res = await visitApi.create({
        appointmentId: visitModal._id,
        chiefComplaint,
      });
      toast.success('بدأت الزيارة — أكمل التوثيق في شاشة الزيارة');
      setVisitModal(null);
      /* Phase 5: documentation, performed services and completion all live
         in the clinical workspace */
      const newVisitId = res.data?.visit?._id;
      if (newVisitId) router.push(`/doctor/visits/${newVisitId}`);
      else loadQueue();
    } catch {
      /* handled by interceptor */
    } finally {
      setSaving(false);
    }
  };

  const openRx = (entry: QueueEntry) => {
    setRxItems([{ medication: '', dosage: '', frequency: '', duration: '', instructions: '' }]);
    setRxNotes('');
    setRxModal(entry);
  };

  const savePrescription = async () => {
    if (!rxModal) return;
    const items = rxItems.filter((i) => i.medication.trim());
    if (items.length === 0) {
      toast.error('أضف دواءً واحداً على الأقل');
      return;
    }
    setSaving(true);
    try {
      const payload: any = { items, notes: rxNotes };
      const res = await visitApi.getPatientVisits(rxModal.patient?._id || '');
      // attach to latest visit of this appointment chain if exists
      void res;
      payload.appointmentId = rxModal._id;
      await prescriptionApi.create(payload);
      toast.success('تم إصدار الوصفة الطبية وإشعار المريض');
      setRxModal(null);
    } catch { /* handled */ } finally {
      setSaving(false);
    }
  };

  return (
    <DashboardLayout allowedRoles={['doctor']}>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold flex items-center gap-2"><ClipboardList className="h-6 w-6 text-primary" /> طابور الكشوفات</h1>
            <p className="text-muted-foreground mt-1 text-sm">مرضى اليوم مرتبين حسب أوقاتهم</p>
          </div>
          <Button variant="outline" size="sm" onClick={loadQueue}>تحديث</Button>
        </div>

        {loading ? (
          <Card><CardContent className="p-10 text-center"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto" /></CardContent></Card>
        ) : error ? (
          <ErrorState message={error} onRetry={loadQueue} title="تعذر تحميل طابور الكشوفات" />
        ) : queue.length === 0 ? (
          <Card><CardContent className="p-10 text-center text-muted-foreground">لا يوجد مرضى في طابور اليوم</CardContent></Card>
        ) : (
          <div className="space-y-3">
            {queue.map((entry) => (
              <Card key={entry._id}>
                <CardContent className="p-4 flex flex-wrap items-center gap-4">
                  <div className="w-12 h-12 rounded-full bg-primary/10 text-primary font-bold flex items-center justify-center text-lg shrink-0">
                    {entry.position}
                  </div>
                  <div className="flex-1 min-w-[180px]">
                    <p className="font-semibold">{entry.patient?.name || entry.familyMemberName || 'مريض'}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {entry.startTime} — {entry.endTime}
                      {entry.patient?.mrn ? ` • ملف ${entry.patient.mrn}` : ''}
                      {entry.patient?.allergies && entry.patient.allergies.length > 0 ? ` • حساسية: ${entry.patient.allergies.join(', ')}` : ''}
                    </p>
                  </div>
                  <Badge variant={statusLabels[entry.status]?.variant || 'outline'}>
                    {statusLabels[entry.status]?.label || entry.status}
                  </Badge>
                    <div className="flex gap-2">
                      {(entry.status === 'checked_in' || entry.status === 'in_consultation') && (
                        <>
                          {entry.activeVisitId ? (
                            <Button size="sm" onClick={() => router.push(`/doctor/visits/${entry.activeVisitId}`)}>
                              <Stethoscope className="h-4 w-4 ml-1" /> متابعة الزيارة
                            </Button>
                          ) : (
                            <Button size="sm" onClick={() => openVisit(entry)}>
                              <Stethoscope className="h-4 w-4 ml-1" /> كشف
                            </Button>
                          )}
                          <Button size="sm" variant="outline" onClick={() => openRx(entry)}>
                            <Pill className="h-4 w-4 ml-1" /> وصفة
                          </Button>
                          {entry.status === 'in_consultation' && !entry.activeVisitId && (
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() =>
                                appointmentApi
                                  .updateStatus(entry._id, { status: 'in_consultation' })
                                  .then(loadQueue)
                                  .catch(() => {})
                              }
                            >
                              <PlayCircle className="h-4 w-4 ml-1" /> بدء
                            </Button>
                          )}
                          {entry.activeVisitId && (
                            <span className="text-xs text-muted-foreground self-center flex items-center gap-1">
                              <ArrowLeftCircle className="h-3 w-3" /> الإكمال من شاشة الزيارة
                            </span>
                          )}
                        </>
                      )}
                    {['pending', 'confirmed'].includes(entry.status) && (
                      <span className="text-xs text-muted-foreground self-center">بانتظار تسجيل الحضور من الاستقبال</span>
                    )}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}

        {/* Visit start modal — full documentation happens in the workspace */}
        <Modal isOpen={!!visitModal} onClose={() => setVisitModal(null)} title={`كشف طبي — ${visitModal?.patient?.name || ''}`}>
          <div className="space-y-3">
            <Input label="الشكوى الرئيسية" value={chiefComplaint} onChange={(e: any) => setChiefComplaint(e.target.value)} />
            <p className="text-xs text-muted-foreground">التوثيق التفصيلي والخدمات المنفذة تتم في شاشة الزيارة بعد البدء</p>
            <div className="flex gap-2 justify-end pt-2">
              <Button variant="outline" onClick={() => setVisitModal(null)}>إلغاء</Button>
              <Button loading={saving} onClick={saveVisit}>بدء الزيارة</Button>
            </div>
          </div>
        </Modal>

        {/* Prescription modal */}
        <Modal isOpen={!!rxModal} onClose={() => setRxModal(null)} title={`وصفة طبية — ${rxModal?.patient?.name || ''}`}>
          <div className="space-y-3 max-h-[70vh] overflow-y-auto pl-1">
            {rxItems.map((item, idx) => (
              <div key={idx} className="p-3 border rounded-lg space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <Input label="الدواء" value={item.medication} onChange={(e: any) => setRxItems(rxItems.map((it, i) => i === idx ? { ...it, medication: e.target.value } : it))} />
                  <Input label="الجرعة" value={item.dosage} onChange={(e: any) => setRxItems(rxItems.map((it, i) => i === idx ? { ...it, dosage: e.target.value } : it))} />
                  <Input label="التكرار" placeholder="مرتين يومياً" value={item.frequency} onChange={(e: any) => setRxItems(rxItems.map((it, i) => i === idx ? { ...it, frequency: e.target.value } : it))} />
                  <Input label="المدة" placeholder="7 أيام" value={item.duration} onChange={(e: any) => setRxItems(rxItems.map((it, i) => i === idx ? { ...it, duration: e.target.value } : it))} />
                </div>
                <Input label="تعليمات" value={item.instructions} onChange={(e: any) => setRxItems(rxItems.map((it, i) => i === idx ? { ...it, instructions: e.target.value } : it))} />
                {rxItems.length > 1 && (
                  <Button size="sm" variant="ghost" className="text-destructive" onClick={() => setRxItems(rxItems.filter((_, i) => i !== idx))}>حذف الدواء</Button>
                )}
              </div>
            ))}
            <Button size="sm" variant="outline" onClick={() => setRxItems([...rxItems, { medication: '', dosage: '', frequency: '', duration: '', instructions: '' }])}>
              + إضافة دواء
            </Button>
            <Input label="ملاحظات عامة" value={rxNotes} onChange={(e: any) => setRxNotes(e.target.value)} />
            <div className="flex gap-2 justify-end pt-2">
              <Button variant="outline" onClick={() => setRxModal(null)}>إلغاء</Button>
              <Button loading={saving} onClick={savePrescription}>إصدار الوصفة</Button>
            </div>
          </div>
        </Modal>
      </div>
    </DashboardLayout>
  );
}
