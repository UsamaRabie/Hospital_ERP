'use client';
import { DATE_LOCALE } from '@/lib/format';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { DashboardLayout } from '@/components/shared/DashboardLayout';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { doctorApi, appointmentApi, patientsAdminApi } from '@/lib/api';
import toast from 'react-hot-toast';
import { CalendarPlus, Search } from 'lucide-react';

interface SlotInfo {
  startTime: string;
  endTime: string;
  available: boolean;
}

export default function ReceptionBookPage() {
  const router = useRouter();
  const [step, setStep] = useState(1);

  /* patient */
  const [patientQuery, setPatientQuery] = useState('');
  const [patientResults, setPatientResults] = useState<any[]>([]);
  const [selectedPatient, setSelectedPatient] = useState<any>(null);
  const [searching, setSearching] = useState(false);

  /* doctor */
  const [doctors, setDoctors] = useState<any[]>([]);
  const [doctorId, setDoctorId] = useState('');
  const todayStr = new Date().toISOString().slice(0, 10);
  const [date, setDate] = useState(todayStr);
  const [slots, setSlots] = useState<SlotInfo[]>([]);
  const [slotLoading, setSlotLoading] = useState(false);
  const [selectedSlot, setSelectedSlot] = useState<SlotInfo | null>(null);
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    doctorApi.getAll({ limit: 100 })
      .then((res) => setDoctors(res.data.doctors || []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!doctorId || !date) { setSlots([]); return; }
    setSlotLoading(true);
    setSelectedSlot(null);
    appointmentApi.getAvailability(doctorId, date)
      .then((res) => setSlots(res.data.slots || res.data.data?.slots || []))
      .catch(() => setSlots([]))
      .finally(() => setSlotLoading(false));
  }, [doctorId, date]);

  const searchPatients = useCallback(() => {
    if (!patientQuery.trim()) return;
    setSearching(true);
    patientsAdminApi.search(patientQuery)
      .then((res) => setPatientResults(res.data.patients || []))
      .catch(() => {})
      .finally(() => setSearching(false));
  }, [patientQuery]);

  const submit = async () => {
    if (!selectedPatient || !doctorId || !selectedSlot) return;
    setSaving(true);
    try {
      await appointmentApi.createReceptionBooking({
        patientId: selectedPatient._id,
        doctorId,
        date,
        startTime: selectedSlot.startTime,
        endTime: selectedSlot.endTime,
        reason,
        autoConfirm: true,
      });
      toast.success('تم حجز الموعد بنجاح');
      router.push('/reception/appointments');
    } catch { /* handled */ } finally {
      setSaving(false);
    }
  };

  const steps = ['المريض', 'الطبيب والوقت', 'تأكيد'];

  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'receptionist']}>
      <div className="space-y-6 max-w-3xl mx-auto">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><CalendarPlus className="h-6 w-6 text-primary" /> حجز موعد</h1>
          <p className="text-muted-foreground mt-1 text-sm">حجز حضوري لمريض مسجل أو جديد</p>
        </div>

        {/* Stepper */}
        <div className="flex items-center gap-2">
          {steps.map((s, i) => (
            <div key={s} className="flex items-center gap-2 flex-1">
              <div className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-bold ${step > i ? 'bg-primary text-white' : step === i + 1 ? 'bg-primary/15 text-primary' : 'bg-muted text-muted-foreground'}`}>
                {i + 1}
              </div>
              <span className={`text-sm ${step === i + 1 ? 'font-semibold' : 'text-muted-foreground'}`}>{s}</span>
              {i < steps.length - 1 && <div className="flex-1 h-px bg-border" />}
            </div>
          ))}
        </div>

        {/* Step 1: Patient */}
        {step === 1 && (
          <Card>
            <CardContent className="p-6 space-y-4">
              {selectedPatient ? (
                <div className="flex items-center justify-between p-3 bg-primary/5 rounded-lg">
                  <div>
                    <p className="font-semibold">{selectedPatient.user?.name}</p>
                    <p className="text-xs text-muted-foreground">{selectedPatient.user?.phone} • ملف {selectedPatient.mrn}</p>
                  </div>
                  <Button size="sm" variant="ghost" onClick={() => setSelectedPatient(null)}>تغيير</Button>
                </div>
              ) : (
                <>
                  <div className="flex gap-2">
                    <input
                      placeholder="اسم المريض أو الهاتف"
                      value={patientQuery}
                      onChange={(e) => setPatientQuery(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && searchPatients()}
                      className="flex-1 h-10 rounded-lg border border-input bg-background px-3 text-sm"
                    />
                    <Button onClick={searchPatients} loading={searching}><Search className="h-4 w-4" /></Button>
                  </div>
                  <div className="space-y-2 max-h-64 overflow-y-auto">
                    {patientResults.map((p) => (
                      <button key={p._id} onClick={() => { setSelectedPatient(p); setStep(2); }}
                        className="w-full text-right p-3 rounded-lg border hover:border-primary/50 transition-colors">
                        <p className="font-medium">{p.user?.name}</p>
                        <p className="text-xs text-muted-foreground">{p.user?.phone} • ملف {p.mrn || '—'}</p>
                      </button>
                    ))}
                    {!searching && patientQuery && patientResults.length === 0 && (
                      <p className="text-sm text-muted-foreground text-center py-4">لا توجد نتائج — سجّل المريض أولاً من صفحة المرضى</p>
                    )}
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        )}

        {/* Step 2: Doctor & slot */}
        {step === 2 && (
          <Card>
            <CardContent className="p-6 space-y-4">
              <Select
                label="الطبيب *"
                value={doctorId}
                onChange={(e: any) => setDoctorId(e.target.value)}
                placeholder="اختر الطبيب"
                options={doctors.map((d: any) => ({ value: d._id, label: `د. ${(d.user as any)?.name} — ${d.specialty}` }))}
              />
              <Input label="التاريخ *" type="date" value={date} onChange={(e: any) => setDate(e.target.value)} />

              {slotLoading ? (
                <p className="text-sm text-muted-foreground py-4 text-center">جارٍ تحميل الأوقات...</p>
              ) : slots.length > 0 ? (
                <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-2">
                  {slots.map((s) => (
                    <button
                      key={s.startTime}
                      disabled={!s.available}
                      onClick={() => setSelectedSlot(s)}
                      dir="ltr"
                      className={`py-2 px-1 rounded-lg text-xs font-medium border transition-colors ${
                        selectedSlot?.startTime === s.startTime
                          ? 'bg-primary text-white border-primary'
                          : s.available
                            ? 'border-border hover:border-primary/60'
                            : 'bg-muted text-muted-foreground/40 line-through cursor-not-allowed'
                      }`}
                    >
                      {s.startTime}
                    </button>
                  ))}
                </div>
              ) : doctorId ? (
                <p className="text-sm text-muted-foreground py-4 text-center">لا توجد أوقات متاحة في هذا التاريخ</p>
              ) : null}

              <Input label="سبب الزيارة (اختياري)" value={reason} onChange={(e: any) => setReason(e.target.value)} />
              <div className="flex justify-between">
                <Button variant="outline" onClick={() => setStep(1)}>رجوع</Button>
                <Button disabled={!doctorId || !selectedSlot} onClick={() => setStep(3)}>متابعة</Button>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Step 3: confirm */}
        {step === 3 && selectedSlot && selectedPatient && (
          <Card>
            <CardContent className="p-6 space-y-3">
              <div className="space-y-2 text-sm">
                <div className="flex justify-between"><span className="text-muted-foreground">المريض:</span><span className="font-semibold">{selectedPatient.user?.name}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">التاريخ:</span><span className="font-semibold">{new Date(date).toLocaleDateString(DATE_LOCALE, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">الوقت:</span><span className="font-semibold" dir="ltr">{selectedSlot.startTime} — {selectedSlot.endTime}</span></div>
              </div>
              <p className="text-xs text-muted-foreground">سيتم تأكيد الحجز تلقائياً وإشعار المريض والطبيب.</p>
              <div className="flex justify-between pt-2">
                <Button variant="outline" onClick={() => setStep(2)}>رجوع</Button>
                <Button loading={saving} onClick={submit}>تأكيد الحجز</Button>
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    </DashboardLayout>
  );
}
