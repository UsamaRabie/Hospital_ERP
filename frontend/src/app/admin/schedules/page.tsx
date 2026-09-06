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
  { value: 'saturday', label: 'Ø§Ù„Ø³Ø¨Øª' },
  { value: 'sunday', label: 'Ø§Ù„Ø£Ø­Ø¯' },
  { value: 'monday', label: 'Ø§Ù„Ø¥Ø«Ù†ÙŠÙ†' },
  { value: 'tuesday', label: 'Ø§Ù„Ø«Ù„Ø§Ø«Ø§Ø¡' },
  { value: 'wednesday', label: 'Ø§Ù„Ø£Ø±Ø¨Ø¹Ø§Ø¡' },
  { value: 'thursday', label: 'Ø§Ù„Ø®Ù…ÙŠØ³' },
  { value: 'friday', label: 'Ø§Ù„Ø¬Ù…Ø¹Ø©' },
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
      toast.success('ØªÙ… Ø­ÙØ¸ Ø§Ù„Ø¬Ø¯ÙˆÙ„');
      setEditDoctor(null);
      load();
    } catch { /* handled */ }
    finally { setSaving(false); }
  };

  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'receptionist']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><CalendarClock className="h-6 w-6 text-primary" /> Ø¬Ø¯Ø§ÙˆÙ„ Ø¯ÙˆØ§Ù… Ø§Ù„Ø£Ø·Ø¨Ø§Ø¡</h1>
          <p className="text-muted-foreground mt-1 text-sm">Ù†Ø¸Ø±Ø© Ø´Ø§Ù…Ù„Ø© Ø¹Ù„Ù‰ Ø¯ÙˆØ§Ù… Ø¬Ù…ÙŠØ¹ Ø§Ù„Ø£Ø·Ø¨Ø§Ø¡ â€” Ø§Ù„Ø£Ø·Ø¨Ø§Ø¡ Ù„Ø§ ÙŠØ¹Ø¯Ù„ÙˆÙ† Ø¬Ø¯Ø§ÙˆÙ„Ù‡Ù… Ø¨Ø£Ù†ÙØ³Ù‡Ù…</p>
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
                        <p className="font-semibold">Ø¯. {(doc.user as any)?.name}</p>
                        <p className="text-xs text-muted-foreground mt-0.5">{(doc.specialtyRef as any)?.name || doc.specialty}</p>
                      </div>
                      {canSchedule && (
                        <Button size="sm" variant="ghost" onClick={() => openEditor(doc)}><Pencil className="h-3.5 w-3.5" /></Button>
                      )}
                    </div>
                    {!sched ? (
                      <p className="text-xs text-muted-foreground">Ù„Ø§ ÙŠÙˆØ¬Ø¯ Ø¬Ø¯ÙˆÙ„ Ø¨Ø¹Ø¯</p>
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
        <Modal isOpen={!!editDoctor} onClose={() => setEditDoctor(null)} title={`Ø¬Ø¯ÙˆÙ„ Ø¯ÙˆØ§Ù… â€” Ø¯. ${(editDoctor?.user as any)?.name || ''}`}>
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
                          <span className="text-muted-foreground text-sm">â€”</span>
                          <input type="time" dir="ltr" value={p.end}
                            onChange={(e) => updateDay({ periods: day.periods.map((pp: any, i: number) => i === pi ? { ...pp, end: e.target.value } : pp) })}
                            className="h-9 rounded-md border border-input bg-background px-2 text-sm" />
                          {day.periods.length > 1 && (
                            <button className="text-destructive text-xs" onClick={() => updateDay({ periods: day.periods.filter((_: any, i: number) => i !== pi) })}>Ø­Ø°Ù</button>
                          )}
                        </div>
                      ))}
                      <button className="text-xs text-primary" onClick={() => updateDay({ periods: [...day.periods, { start: '18:00', end: '21:00' }] })}>
                        + Ø¥Ø¶Ø§ÙØ© ÙØªØ±Ø©
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
            <Input label="Ù…Ø¯Ø© Ø§Ù„ÙƒØ´Ù Ø¨Ø§Ù„Ø¯Ù‚Ø§Ø¦Ù‚" type="number" value={editDuration} onChange={(e: any) => setEditDuration(Number(e.target.value))} />
            <div className="flex gap-2 justify-end pt-2 sticky bottom-0 bg-background py-2">
              <Button variant="outline" onClick={() => setEditDoctor(null)}>Ø¥Ù„ØºØ§Ø¡</Button>
              <Button loading={saving} onClick={save}>Ø­ÙØ¸ Ø§Ù„Ø¬Ø¯ÙˆÙ„</Button>
            </div>
          </div>
        </Modal>
      </div>
    </DashboardLayout>
  );
}
