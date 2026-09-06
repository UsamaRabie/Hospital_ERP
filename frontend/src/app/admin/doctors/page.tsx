'use client';

import { useCallback, useEffect, useState } from 'react';
import { DashboardLayout } from '@/components/shared/DashboardLayout';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Modal } from '@/components/ui/modal';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { doctorAdminApi, hospitalApi, doctorApi } from '@/lib/api';
import { useDebouncedValue } from '@/lib/useDebouncedValue';
import { useAppSelector } from '@/hooks/redux';
import { hasAnyPermission, PERMISSIONS } from '@/lib/permissions';
import toast from 'react-hot-toast';
import { Stethoscope, UserPlus, CalendarClock, CalendarOff, Power, Pencil } from 'lucide-react';

const DAY_NAMES: { value: string; label: string }[] = [
  { value: 'saturday', label: 'Ø§Ù„Ø³Ø¨Øª' },
  { value: 'sunday', label: 'Ø§Ù„Ø£Ø­Ø¯' },
  { value: 'monday', label: 'Ø§Ù„Ø¥Ø«Ù†ÙŠÙ†' },
  { value: 'tuesday', label: 'Ø§Ù„Ø«Ù„Ø§Ø«Ø§Ø¡' },
  { value: 'wednesday', label: 'Ø§Ù„Ø£Ø±Ø¨Ø¹Ø§Ø¡' },
  { value: 'thursday', label: 'Ø§Ù„Ø®Ù…ÙŠØ³' },
  { value: 'friday', label: 'Ø§Ù„Ø¬Ù…Ø¹Ø©' },
];

const employmentLabels: Record<string, string> = {
  active: 'Ù†Ø´Ø·',
  suspended: 'Ù…ÙˆÙ‚ÙˆÙ',
  on_leave: 'ÙÙŠ Ø¥Ø¬Ø§Ø²Ø©',
  terminated: 'Ù…Ù†ØªÙ‡ÙŠØ© Ø®Ø¯Ù…Ø§ØªÙ‡',
};

export default function AdminDoctorsPage() {
  const user = useAppSelector((s) => s.auth.user);
  const perms = user?.permissions;
  const canManage = hasAnyPermission(perms, [PERMISSIONS.DOCTORS_CREATE]);
  const canSchedule = hasAnyPermission(perms, [PERMISSIONS.DOCTORS_SCHEDULE_MANAGE]);

  const [doctors, setDoctors] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search, 300);

  /* create modal */
  const [createOpen, setCreateOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ name: '', email: '', password: '', phone: '', specialty: '', experience: '', consultationFee: '', bio: '' });

  /* schedule modal */
  const [scheduleDoctor, setScheduleDoctor] = useState<any>(null);
  const [scheduleDays, setScheduleDays] = useState<any[]>([]);
  const [slotDuration, setSlotDuration] = useState(30);

  const load = useCallback(() => {
    setLoading(true);
    doctorAdminApi.getAll(debouncedSearch ? { search: debouncedSearch } : {})
      .then((res) => setDoctors(res.data.doctors || []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [debouncedSearch]);

  useEffect(() => { load(); }, [load]);

  const submitCreate = async () => {
    if (!form.name || !form.email || !form.password || !form.specialty) {
      toast.error('Ø£ÙƒÙ…Ù„ Ø§Ù„Ø­Ù‚ÙˆÙ„ Ø§Ù„Ù…Ø·Ù„ÙˆØ¨Ø©');
      return;
    }
    setSaving(true);
    try {
      await doctorAdminApi.create({
        name: form.name,
        email: form.email,
        password: form.password,
        phone: form.phone || undefined,
        specialty: form.specialty,
        experience: Number(form.experience) || 0,
        consultationFee: Number(form.consultationFee) || 0,
        bio: form.bio || undefined,
        gender: 'male',
        qualifications: [],
        certifications: [],
        clinicLocation: '',
      });
      toast.success('ØªÙ… Ø¥Ù†Ø´Ø§Ø¡ Ø§Ù„Ø·Ø¨ÙŠØ¨ Ø¨Ù†Ø¬Ø§Ø­');
      setCreateOpen(false);
      setForm({ name: '', email: '', password: '', phone: '', specialty: '', experience: '', consultationFee: '', bio: '' });
      load();
    } catch { /* handled */ } finally {
      setSaving(false);
    }
  };

  const setStatus = async (doc: any, employmentStatus: string) => {
    try {
      await doctorAdminApi.setStatus(doc._id, employmentStatus);
      toast.success('ØªÙ… ØªØ­Ø¯ÙŠØ« Ø­Ø§Ù„Ø© Ø§Ù„Ø·Ø¨ÙŠØ¨');
      load();
    } catch { /* handled */ }
  };

  const openSchedule = async (doc: any) => {
    setScheduleDoctor(doc);
    try {
      const res = await doctorAdminApi.getSchedule(doc._id);
      const sched = res.data.schedule || res.data.data?.schedule;
      if (sched?.days) {
        /* normalize to backend schema: { day, isWorking, periods: [{start,end}], breaks } */
        const normalized = DAY_NAMES.map(({ value }) => {
          const found = sched.days.find((d: any) => d.day === value);
          return {
            day: value,
            isWorking: !!found?.isWorking,
            periods: found?.periods?.length ? found.periods.map((p: any) => ({ start: p.start, end: p.end })) : [],
            breaks: found?.breaks?.length ? found.breaks : [],
          };
        });
        setScheduleDays(normalized);
        setSlotDuration(sched.slotDuration || 30);
      }
    } catch { /* handled */ }
  };

  const saveSchedule = async () => {
    if (!scheduleDoctor) return;
    setSaving(true);
    try {
      await doctorAdminApi.saveSchedule(scheduleDoctor._id, { days: scheduleDays, slotDuration });
      toast.success('ØªÙ… Ø­ÙØ¸ Ø¬Ø¯ÙˆÙ„ Ø§Ù„Ø¯ÙˆØ§Ù…');
      setScheduleDoctor(null);
      load();
    } catch { /* handled */ } finally {
      setSaving(false);
    }
  };

  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'receptionist', 'accountant']}>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold flex items-center gap-2"><Stethoscope className="h-6 w-6 text-primary" /> Ø£Ø·Ø¨Ø§Ø¡ Ø§Ù„Ù…Ø³ØªØ´ÙÙ‰</h1>
            <p className="text-muted-foreground mt-1 text-sm">{doctors.length} Ø·Ø¨ÙŠØ¨</p>
          </div>
          {canManage && (
            <Button onClick={() => setCreateOpen(true)}><UserPlus className="h-4 w-4 ml-1" /> Ø¥Ø¶Ø§ÙØ© Ø·Ø¨ÙŠØ¨</Button>
          )}
        </div>

        <div className="relative max-w-md">
          <input
            placeholder="Ø¨Ø­Ø« Ø¨Ø§Ù„Ø§Ø³Ù… Ø£Ùˆ Ø§Ù„Ø¨Ø±ÙŠØ¯"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full h-10 rounded-lg border border-input bg-background px-3 text-sm"
          />
        </div>

        {loading ? (
          <Card><CardContent className="p-10 text-center"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto" /></CardContent></Card>
        ) : (
          <div className="space-y-3">
            {doctors.map((doc: any) => (
              <Card key={doc._id}>
                <CardContent className="p-4 flex flex-wrap items-center gap-4">
                  <div className="flex-1 min-w-[200px]">
                    <p className="font-semibold">Ø¯. {(doc.user as any)?.name}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {(doc.specialtyRef as any)?.name || doc.specialty}
                      {doc.department ? ` â€¢ ${(doc.department as any).name}` : ''}
                    </p>
                    <p className="text-xs text-muted-foreground" dir="ltr">{(doc.user as any)?.email}</p>
                  </div>
                  <Badge variant={doc.employmentStatus === 'active' ? 'default' : 'outline'}>
                    {employmentLabels[doc.employmentStatus] || doc.employmentStatus}
                  </Badge>
                  <div className="flex gap-2">
                    {canSchedule && (
                      <>
                        <Button size="sm" variant="outline" onClick={() => openSchedule(doc)}>
                          <CalendarClock className="h-4 w-4 ml-1" /> Ø§Ù„Ø¯ÙˆØ§Ù…
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => window.location.href = '/admin/leaves'}>
                          <CalendarOff className="h-4 w-4 ml-1" /> Ø§Ù„Ø¥Ø¬Ø§Ø²Ø§Øª
                        </Button>
                      </>
                    )}
                    {canManage && doc.employmentStatus === 'active' && (
                      <Button size="sm" variant="ghost" className="text-destructive" onClick={() => setStatus(doc, 'suspended')}>
                        <Power className="h-4 w-4 ml-1" /> Ø¥ÙŠÙ‚Ø§Ù
                      </Button>
                    )}
                    {canManage && doc.employmentStatus === 'suspended' && (
                      <Button size="sm" variant="ghost" onClick={() => setStatus(doc, 'active')}>
                        <Power className="h-4 w-4 ml-1" /> ØªÙØ¹ÙŠÙ„
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}

        {/* Create doctor */}
        <Modal isOpen={createOpen} onClose={() => setCreateOpen(false)} title="Ø¥Ø¶Ø§ÙØ© Ø·Ø¨ÙŠØ¨ Ø¬Ø¯ÙŠØ¯">
          <div className="space-y-3 max-h-[70vh] overflow-y-auto pl-1">
            <Input label="Ø§Ù„Ø§Ø³Ù… Ø§Ù„ÙƒØ§Ù…Ù„ *" value={form.name} onChange={(e: any) => setForm({ ...form, name: e.target.value })} />
            <Input label="Ø§Ù„Ø¨Ø±ÙŠØ¯ Ø§Ù„Ø¥Ù„ÙƒØªØ±ÙˆÙ†ÙŠ *" type="email" dir="ltr" value={form.email} onChange={(e: any) => setForm({ ...form, email: e.target.value })} />
            <Input label="ÙƒÙ„Ù…Ø© Ø§Ù„Ù…Ø±ÙˆØ± Ø§Ù„Ù…Ø¤Ù‚ØªØ© *" dir="ltr" value={form.password} onChange={(e: any) => setForm({ ...form, password: e.target.value })} />
            <Input label="Ø§Ù„Ù‡Ø§ØªÙ (Ø§Ø®ØªÙŠØ§Ø±ÙŠ)" dir="ltr" value={form.phone} onChange={(e: any) => setForm({ ...form, phone: e.target.value })} />
            <Input label="Ø§Ù„ØªØ®ØµØµ *" value={form.specialty} onChange={(e: any) => setForm({ ...form, specialty: e.target.value })} />
            <div className="grid grid-cols-2 gap-3">
              <Input label="Ø³Ù†ÙˆØ§Øª Ø§Ù„Ø®Ø¨Ø±Ø©" type="number" value={form.experience} onChange={(e: any) => setForm({ ...form, experience: e.target.value })} />
              <Input label="Ø³Ø¹Ø± Ø§Ù„ÙƒØ´Ù" type="number" value={form.consultationFee} onChange={(e: any) => setForm({ ...form, consultationFee: e.target.value })} />
            </div>
            <Input label="Ù†Ø¨Ø°Ø© (Ø§Ø®ØªÙŠØ§Ø±ÙŠ)" value={form.bio} onChange={(e: any) => setForm({ ...form, bio: e.target.value })} />
            <div className="flex gap-2 justify-end pt-2">
              <Button variant="outline" onClick={() => setCreateOpen(false)}>Ø¥Ù„ØºØ§Ø¡</Button>
              <Button loading={saving} onClick={submitCreate}>Ø¥Ù†Ø´Ø§Ø¡</Button>
            </div>
          </div>
        </Modal>

        {/* Schedule editor â€” backend schema: isWorking + periods[{start,end}] */}
        <Modal isOpen={!!scheduleDoctor} onClose={() => setScheduleDoctor(null)} title={`Ø¬Ø¯ÙˆÙ„ Ø¯ÙˆØ§Ù… â€” Ø¯. ${(scheduleDoctor?.user as any)?.name || ''}`}>
          <div className="space-y-2 max-h-[70vh] overflow-y-auto pl-1">
            {DAY_NAMES.map((dn) => {
              const dayIdx = scheduleDays.findIndex((d) => d.day === dn.value);
              if (dayIdx === -1) return null;
              const day = scheduleDays[dayIdx];
              const updateDay = (patch: any) =>
                setScheduleDays(scheduleDays.map((d) => (d.day === dn.value ? { ...d, ...patch } : d)));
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
            <Input label="Ù…Ø¯Ø© Ø§Ù„ÙƒØ´Ù Ø¨Ø§Ù„Ø¯Ù‚Ø§Ø¦Ù‚" type="number" value={slotDuration} onChange={(e: any) => setSlotDuration(Number(e.target.value))} />
            <div className="flex gap-2 justify-end pt-2 sticky bottom-0 bg-background py-2">
              <Button variant="outline" onClick={() => setScheduleDoctor(null)}>Ø¥Ù„ØºØ§Ø¡</Button>
              <Button loading={saving} onClick={saveSchedule}>Ø­ÙØ¸ Ø§Ù„Ø¬Ø¯ÙˆÙ„</Button>
            </div>
          </div>
        </Modal>
      </div>
    </DashboardLayout>
  );
}
