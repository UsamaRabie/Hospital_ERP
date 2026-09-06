'use client';

import { useCallback, useEffect, useState } from 'react';
import { DashboardLayout } from '@/components/shared/DashboardLayout';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { appointmentApi } from '@/lib/api';
import { formatTime12h } from '@/lib/utils';
import toast from 'react-hot-toast';
import { DoorOpen, Search } from 'lucide-react';

export default function CheckInPage() {
  const [appointments, setAppointments] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [processingId, setProcessingId] = useState<string | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    appointmentApi.getAll({ date: new Date().toISOString().slice(0, 10) })
      .then((res) => setAppointments(res.data.appointments || []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    load();
    const interval = setInterval(load, 60000);
    return () => clearInterval(interval);
  }, [load]);

  const checkIn = async (appt: any) => {
    setProcessingId(appt._id);
    try {
      await appointmentApi.updateStatus(appt._id, { status: 'checked_in' });
      toast.success('تم تسجيل الحضور');
      load();
    } catch { /* handled */ }
    finally { setProcessingId(null); }
  };

  const filtered = appointments.filter((a: any) => {
    if (!search) return true;
    const name = a.patient?.user?.name || '';
    const mrn = a.patient?.mrn || '';
    return name.includes(search) || String(mrn).includes(search);
  });

  const waitingCount = filtered.filter((a: any) => a.status === 'checked_in').length;

  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'receptionist', 'nurse']}>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold flex items-center gap-2"><DoorOpen className="h-6 w-6 text-primary" /> تسجيل الحضور</h1>
            <p className="text-muted-foreground mt-1 text-sm">مواعيد اليوم — {waitingCount} في الانتظار</p>
          </div>
        </div>

        <div className="relative max-w-md">
          <Search className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <input
            placeholder="بحث باسم المريض أو الرقم الطبي"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full h-10 rounded-lg border border-input bg-background pr-9 pl-3 text-sm"
          />
        </div>

        {loading ? (
          <Card><CardContent className="p-10 text-center"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto" /></CardContent></Card>
        ) : (
          <Card>
            <CardContent className="p-0 divide-y">
              {filtered.length === 0 && (
                <p className="p-8 text-center text-muted-foreground">لا توجد مواعيد اليوم</p>
              )}
              {filtered.map((appt: any) => (
                <div key={appt._id} className="flex items-center justify-between gap-3 p-4 hover:bg-muted/40">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="font-medium">{appt.patient?.user?.name || 'مريض'}</p>
                      {appt.patient?.mrn && <span className="text-xs text-muted-foreground" dir="ltr">{appt.patient.mrn}</span>}
                    </div>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      د. {appt.doctor?.user?.name} • {formatTime12h(appt.startTime)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Badge variant={
                      appt.status === 'completed' ? 'default' :
                      appt.status === 'checked_in' || appt.status === 'in_consultation' ? 'secondary' : 'outline'
                    }>
                      {{
                        pending: 'بانتظار الموافقة', confirmed: 'مؤكد', checked_in: 'حضر',
                        in_consultation: 'داخل الكشف', completed: 'منتهي',
                        cancelled: 'ملغي', no_show: 'لم يحضر', rejected: 'مرفوض', rescheduled: 'معاد جدولته',
                      }[appt.status as string] || appt.status}
                    </Badge>
                    {['confirmed', 'pending'].includes(appt.status) && (
                      <Button size="sm" loading={processingId === appt._id} onClick={() => checkIn(appt)}>
                        تسجيل حضور
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        )}
      </div>
    </DashboardLayout>
  );
}
