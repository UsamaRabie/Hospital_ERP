'use client';
import { NUMBER_LOCALE } from '@/lib/format';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { DashboardLayout } from '@/components/shared/DashboardLayout';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { doctorApi, appointmentApi } from '@/lib/api';
import toast from 'react-hot-toast';
import { CalendarPlus, Wallet } from 'lucide-react';

interface SlotInfo {
  startTime: string;
  endTime: string;
  available: boolean;
}

interface DoctorOption {
  _id: string;
  user?: { name?: string };
  specialty?: string;
}

export default function BookAppointmentPage() {
  const router = useRouter();

  const [doctors, setDoctors] = useState<DoctorOption[]>([]);
  const [doctorId, setDoctorId] = useState('');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [slots, setSlots] = useState<SlotInfo[]>([]);
  const [slotLoading, setSlotLoading] = useState(false);
  const [selectedSlot, setSelectedSlot] = useState<SlotInfo | null>(null);
  const [reason, setReason] = useState('');
  const [price, setPrice] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    doctorApi
      .getAll({ limit: 100 })
      .then((res) => setDoctors(res.data.doctors || []))
      .catch(() => {});
    appointmentApi
      .getConsultationPrice()
      .then((res) => setPrice(Number(res.data.price ?? 0)))
      .catch(() => setPrice(null));
  }, []);

  useEffect(() => {
    if (!doctorId || !date) {
      setSlots([]);
      return;
    }
    setSlotLoading(true);
    setSelectedSlot(null);
    appointmentApi
      .getAvailability(doctorId, date)
      /* The API answers { success, availability: { date, slots } }; reading
         only res.data.slots left this screen permanently at "no slots
         available", so a patient could never pick a time. */
      .then((res) => setSlots(res.data.availability?.slots || res.data.slots || res.data.data?.slots || []))
      .catch(() => setSlots([]))
      .finally(() => setSlotLoading(false));
  }, [doctorId, date]);

  const submit = async () => {
    if (!doctorId || !selectedSlot) {
      toast.error('اختر الطبيب والوقت أولاً');
      return;
    }
    setSaving(true);
    try {
      await appointmentApi.book({
        doctorId,
        date,
        startTime: selectedSlot.startTime,
        endTime: selectedSlot.endTime,
        reason,
      });
      toast.success('تم حجز الموعد');
      router.push('/appointments');
    } catch {
      /* the API message is surfaced by the client interceptor */
    } finally {
      setSaving(false);
    }
  };

  const doctorOptions = doctors.map((doc) => ({
    value: doc._id,
    label: `${doc.user?.name || 'طبيب'}${doc.specialty ? ' — ' + doc.specialty : ''}`,
  }));

  return (
    <DashboardLayout allowedRoles={['patient']}>
      <div className="space-y-6 max-w-3xl mx-auto">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <CalendarPlus className="h-6 w-6 text-primary" /> حجز موعد
          </h1>
          <p className="text-muted-foreground mt-1 text-sm">
            اختر الطبيب والوقت المناسب، ويصل التأكيد على مواعيدك.
          </p>
        </div>

        <Card>
          <CardContent className="p-6 space-y-5">
            <Select
              label="الطبيب"
              options={doctorOptions}
              placeholder="اختر الطبيب"
              value={doctorId}
              onChange={(e) => setDoctorId(e.target.value)}
            />

            <Input
              label="التاريخ"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />

            <div className="flex items-center gap-2 rounded-lg bg-muted p-3 text-sm">
              <Wallet className="h-4 w-4 text-primary" />
              <span>سعر الكشف: </span>
              <span className="font-semibold">
                {price === null ? '—' : `${price.toLocaleString(NUMBER_LOCALE)} ج.م`}
              </span>
              <span className="text-muted-foreground">(من كتالوج الخدمات)</span>
            </div>

            <div>
              <p className="text-sm font-medium mb-2">المواعيد المتاحة</p>
              {slotLoading ? (
                <p className="text-sm text-muted-foreground">جاري التحميل…</p>
              ) : !doctorId ? (
                <p className="text-sm text-muted-foreground">اختر الطبيب لعرض المواعيد.</p>
              ) : slots.filter((s) => s.available).length === 0 ? (
                <p className="text-sm text-muted-foreground">لا توجد مواعيد متاحة في هذا اليوم.</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {slots
                    .filter((s) => s.available)
                    .map((slot) => (
                      <button
                        key={slot.startTime}
                        type="button"
                        onClick={() => setSelectedSlot(slot)}
                        className={`rounded-lg border px-3 py-2 text-sm transition-colors ${
                          selectedSlot?.startTime === slot.startTime
                            ? 'border-primary bg-primary text-primary-foreground'
                            : 'border-input hover:bg-muted'
                        }`}
                      >
                        {slot.startTime}
                      </button>
                    ))}
                </div>
              )}
            </div>

            <Input
              label="سبب الزيارة (اختياري)"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />

            <Button className="w-full" onClick={submit} loading={saving} disabled={!selectedSlot}>
              تأكيد الحجز
            </Button>
          </CardContent>
        </Card>
      </div>
    </DashboardLayout>
  );
}
