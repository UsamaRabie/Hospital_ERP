'use client';

import { useCallback, useEffect, useState } from 'react';
import { DashboardLayout } from '@/components/shared/DashboardLayout';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Modal } from '@/components/ui/modal';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { doctorAdminApi } from '@/lib/api';
import { useAppSelector } from '@/hooks/redux';
import { hasAnyPermission, PERMISSIONS } from '@/lib/permissions';
import toast from 'react-hot-toast';
import { CalendarClock, Pencil } from 'lucide-react';

const DAY_NAMES: { value: string; label: string }[] = [
  { value: 'saturday', label: 'السبت' },
  { value: 'sunday', label: 'الأحد' },
  { value: 'monday', label: 'الإثنين' },
  { value: 'tuesday', label: 'الثلاثاء' },
  { value: 'wednesday', label: 'الأربعاء' },
  { value: 'thursday', label: 'الخميس' },
  { value: 'friday', label: 'الجمعة' },
];

export default function AdminSchedulesPage() {
  const user = useAppSelector((s) => s.auth.user);
  const canSchedule = hasAnyPermission(user?.permissions, [PERMISSIONS.DOCTORS_SCHEDULE_MANAGE]);

  const [doctors, setDoctors] = useState<any[]>([]);
  const [schedules, setSchedules] = useState<Record<string, any>>({});
  const [loading, setLoading] = useState(true);

  const [editDoctor, setEditDoctor] = useState<any>(null);
  const [editDays, setEditDays] = useState<any[]>([]);
  const [editDuration, setEditDuration] = useState(30);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await doctorAdminApi.getAll({ limit: 200 });
      const docs = res.data.doctors || [];
      setDoctors(docs);
      const results = await Promise.all(
        docs.map((d: any) =>
          doctorAdminApi.getSchedule(d._id)
            .then((r) => [d._id, r.data.schedule || r.data.data?.schedule] as const)
            .catch(() => [d._id, null] as const)
        )
      );
      setSchedules(Object.fromEntries(results));
    } catch { /* handled */ }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  const openEditor = (doc: any) => {
    const sched = schedules[doc._id];
    setEditDoctor(doc);
    setEditDays(
      DAY_NAMES.map(({ value }) => {
        const found = sched?.days?.find((d: any) => d.day === value);
        return {
          day: value,
          isWorking: !!found?.isWorking,
          periods: found?.periods?.length ? found.periods.map((p: any) => ({ start: p.start, end: p.end })) : [],
          breaks: found?.breaks || [],
        };
      })
    );
    setEditDuration(sched?.slotDuration || 30);
  };

  const save = async () => {
    if (!editDoctor) return;
    setSaving(true);
    try {
      await doctorAdminApi.saveSchedule(editDoctor._id, { days: editDays, slotDuration: editDuration });
      toast.success('تم حفظ الجدول');
      setEditDoctor(null);
      load();
    } catch { /* handled */ }
    finally { setSaving(false); }
  };

  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'super_admin', 'receptionist']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><CalendarClock className="h-6 w-6 text-primary" /> جداول دوام الأطباء</h1>
          <p className="text-muted-foreground mt-1 text-sm">نظرة شاملة على دوام جميع الأطباء — الأطباء لا يعدلون جداولهم بأنفسهم</p>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {[1, 2, 3, 4, 5, 6].map((i) => <Skeleton key={i} className="h-44 rounded-xl" />)}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {doctors.map((doc: any) => {
              const sched = schedules[doc._id];
              return (
                <Card key={doc._id}>
                  <CardContent className="p-4 space-y-3">
                    <div className="flex items-start justify-between">
                      <div>
                        <p className="font-semibold">د. {(doc.user as any)?.name}</p>
                        <p className="text-xs text-muted-foreground mt-0.5">{(doc.specialtyRef as any)?.name || doc.specialty}</p>
                      </div>
                      {canSchedule && (
                        <Button size="sm" variant="ghost" onClick={() => openEditor(doc)}><Pencil className="h-3.5 w-3.5" /></Button>
                      )}
                    </div>
                    {!sched ? (
                      <p className="text-xs text-muted-foreground">لا يوجد جدول بعد</p>
                    ) : (
                      <>
                        <div className="flex flex-wrap gap-1">
                          {DAY_NAMES.map((dn) => {
                            const day = sched.days?.find((d: any) => d.day === dn.value);
                            return (
                              <Badge key={dn.value} variant={day?.isWorking ? 'default' : 'outline'} className="text-[10px] px-1.5 py-0">
                                {dn.label}
                              </Badge>
                            );
                          })}
                        </div>
                        <div className="text-xs text-muted-foreground space-y-0.5" dir="ltr">
                          {sched.days?.filter((d: any) => d.isWorking).map((d: any) => (
                            <p key={d.day}>{DAY_NAMES.find((n) => n.value === d.day)?.label}: {d.periods.map((p: any) => `${p.start}-${p.end}`).join(', ')}</p>
                          ))}
                          <p>Slot duration: {sched.slotDuration} min</p>
                        </div>
                      </>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}

        {/* Editor */}
        <Modal isOpen={!!editDoctor} onClose={() => setEditDoctor(null)} title={`جدول دوام — د. ${(editDoctor?.user as any)?.name || ''}`}>
          <div className="space-y-2 max-h-[70vh] overflow-y-auto pl-1">
            {DAY_NAMES.map((dn) => {
              const dayIdx = editDays.findIndex((d) => d.day === dn.value);
              if (dayIdx === -1) return null;
              const day = editDays[dayIdx];
              const updateDay = (patch: any) =>
                setEditDays(editDays.map((d) => (d.day === dn.value ? { ...d, ...patch } : d)));
              return (
                <div key={dn.value} className="p-3 border rounded-lg space-y-2">
                  <label className="flex items-center gap-2 text-sm font-medium">
                    <input
                      type="checkbox"
                      checked={day.isWorking}
                      onChange={(e) => updateDay({
                        isWorking: e.target.checked,
                        periods: e.target.checked && day.periods.length === 0 ? [{ start: '09:00', end: '17:00' }] : day.periods,
                      })}
                      className="rounded"
                    />
                    {dn.label}
                  </label>
                  {day.isWorking && (
                    <div className="space-y-2">
                      {day.periods.map((p: any, pi: number) => (
                        <div key={pi} className="flex items-center gap-2">
                          <input type="time" dir="ltr" value={p.start}
                            onChange={(e) => updateDay({ periods: day.periods.map((pp: any, i: number) => i === pi ? { ...pp, start: e.target.value } : pp) })}
                            className="h-9 rounded-md border border-input bg-background px-2 text-sm" />
                          <span className="text-muted-foreground text-sm">—</span>
                          <input type="time" dir="ltr" value={p.end}
                            onChange={(e) => updateDay({ periods: day.periods.map((pp: any, i: number) => i === pi ? { ...pp, end: e.target.value } : pp) })}
                            className="h-9 rounded-md border border-input bg-background px-2 text-sm" />
                          {day.periods.length > 1 && (
                            <button className="text-destructive text-xs" onClick={() => updateDay({ periods: day.periods.filter((_: any, i: number) => i !== pi) })}>حذف</button>
                          )}
                        </div>
                      ))}
                      <button className="text-xs text-primary" onClick={() => updateDay({ periods: [...day.periods, { start: '18:00', end: '21:00' }] })}>
                        + إضافة فترة
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
            <Input label="مدة الكشف بالدقائق" type="number" value={editDuration} onChange={(e: any) => setEditDuration(Number(e.target.value))} />
            <div className="flex gap-2 justify-end pt-2 sticky bottom-0 bg-background py-2">
              <Button variant="outline" onClick={() => setEditDoctor(null)}>إلغاء</Button>
              <Button loading={saving} onClick={save}>حفظ الجدول</Button>
            </div>
          </div>
        </Modal>
      </div>
    </DashboardLayout>
  );
}
