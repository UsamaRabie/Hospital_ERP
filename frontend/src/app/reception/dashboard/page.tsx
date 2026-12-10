'use client';

import { useEffect, useState } from 'react';
import { DashboardLayout } from '@/components/shared/DashboardLayout';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { dashboardApi } from '@/lib/api';
import Link from 'next/link';
import { useAppSelector } from '@/hooks/redux';
import {
  CalendarClock, Hourglass, DoorOpen, Globe2, Users, Stethoscope,
  Stethoscope as InConsultation, CheckCircle2, UserX, XCircle,
} from 'lucide-react';

interface ReceptionSummary {
  today: {
    appointments: number;
    awaitingApproval: number;
    checkedIn: number;
    waiting: number;
    completed: number;
    noShow: number;
    cancelled: number;
    onlineBookings: number;
  };
  totals: { patients: number; activeDoctors: number };
}

export default function ReceptionDashboardPage() {
  const [summary, setSummary] = useState<ReceptionSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const role = useAppSelector((s) => s.auth.user?.role);
  /* Nurses share this dashboard but the booking and doctors pages are closed to them. */
  const canBook = role === 'receptionist' || role === 'hospital_admin';

  useEffect(() => {
    dashboardApi.getSummary()
      .then((res) => setSummary(res.data.dashboard))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const cards = [
    { label: 'مواعيد اليوم', value: summary?.today?.appointments ?? 0, icon: <CalendarClock className="h-5 w-5" />, href: '/reception/appointments' },
    { label: 'بانتظار الاعتماد', value: summary?.today?.awaitingApproval ?? 0, icon: <Hourglass className="h-5 w-5" />, href: '/reception/appointments?status=pending' },
    { label: 'حضور مسجل', value: summary?.today?.checkedIn ?? 0, icon: <DoorOpen className="h-5 w-5" /> },
    { label: 'قيد الكشف', value: summary?.today?.waiting ?? 0, icon: <InConsultation className="h-5 w-5" /> },
    { label: 'زيارات مكتملة', value: summary?.today?.completed ?? 0, icon: <CheckCircle2 className="h-5 w-5" />, href: '/reception/appointments?status=completed' },
    { label: 'لم يحضر', value: summary?.today?.noShow ?? 0, icon: <UserX className="h-5 w-5" />, href: '/reception/appointments?status=no_show' },
    { label: 'ملغاة اليوم', value: summary?.today?.cancelled ?? 0, icon: <XCircle className="h-5 w-5" />, href: '/reception/appointments?status=cancelled' },
    { label: 'حجوزات أونلاين', value: summary?.today?.onlineBookings ?? 0, icon: <Globe2 className="h-5 w-5" /> },
    { label: 'إجمالي المرضى', value: summary?.totals?.patients ?? 0, icon: <Users className="h-5 w-5" />, href: '/reception/patients' },
    { label: 'أطباء نشطون', value: summary?.totals?.activeDoctors ?? 0, icon: <Stethoscope className="h-5 w-5" />, ...(canBook ? { href: '/admin/doctors' } : {}) },
  ];

  return (
    <DashboardLayout allowedRoles={['receptionist', 'nurse']}>
      <div className="space-y-8">
        <div>
          <h1 className="text-2xl font-bold">لوحة الاستقبال</h1>
          <p className="text-muted-foreground mt-1">إدارة الحجوزات وحضور المرضى</p>
        </div>

        {loading ? (
          <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
            {[...Array(10)].map((_, i) => (
              <Card key={i}><CardContent className="p-6"><div className="animate-pulse h-16 bg-muted rounded" /></CardContent></Card>
            ))}
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
              {cards.map((c) => (
                <Link key={c.label} href={c.href || '#'}>
                  <Card className="hover:border-primary/40 transition-colors cursor-pointer">
                    <CardContent className="p-6">
                      <div className="flex items-center justify-between">
                        <div>
                          <p className="text-sm text-muted-foreground">{c.label}</p>
                          <p className="text-3xl font-bold mt-2">{c.value}</p>
                        </div>
                        <div className="p-3 rounded-xl bg-primary/10 text-primary">{c.icon}</div>
                      </div>
                    </CardContent>
                  </Card>
                </Link>
              ))}
            </div>

            <div className="flex flex-wrap gap-3">
              {canBook && <Link href="/reception/book"><Button>حجز موعد جديد</Button></Link>}
              <Link href="/reception/patients"><Button variant="outline">تسجيل مريض جديد</Button></Link>
            </div>
          </>
        )}
      </div>
    </DashboardLayout>
  );
}
