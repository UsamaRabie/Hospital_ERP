'use client';

import { useCallback, useEffect, useState } from 'react';
import { DashboardLayout } from '@/components/shared/DashboardLayout';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { useAppSelector } from '@/hooks/redux';
import ErrorState from '@/components/shared/ErrorState';
import { doctorApi } from '@/lib/api';
import type { DoctorStats } from '@/types';
import {
  CalendarCheck, ClipboardList, UserRound, TrendingUp,
  CalendarClock, Ban, UserX, Users,
} from 'lucide-react';
import Link from 'next/link';

export default function DoctorDashboardPage() {
  const user = useAppSelector((state) => state.auth.user);
  const [stats, setStats] = useState<DoctorStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    doctorApi.getStats()
      .then((res) => setStats(res.data.stats))
      .catch((e) => setError(typeof e === 'string' ? e : e?.message || 'تعذر الاتصال بالخادم'))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const cards = [
    { label: 'مواعيد اليوم', value: stats?.todayAppointments ?? 0, icon: <CalendarClock className="h-5 w-5" />, href: '/doctor/queue' },
    { label: 'بانتظار الكشف', value: stats?.todayWaiting ?? 0, icon: <ClipboardList className="h-5 w-5" />, href: '/doctor/queue' },
    { label: 'كشوفات هذا الشهر', value: stats?.thisMonth?.completed ?? 0, icon: <CalendarCheck className="h-5 w-5" /> },
    { label: 'إجمالي المرضى', value: stats?.totalPatients ?? 0, icon: <Users className="h-5 w-5" />, href: '/patients' },
    { label: 'مرضى جدد (الشهر)', value: stats?.thisMonth?.newPatients ?? 0, icon: <TrendingUp className="h-5 w-5" /> },
    { label: 'لم يحضروا (الشهر)', value: stats?.noShowAppointments ?? 0, icon: <UserX className="h-5 w-5" /> },
  ];

  return (
    <DashboardLayout allowedRoles={['doctor']}>
      <div className="space-y-8">
        <div>
          <h1 className="text-2xl font-bold">مرحباً د. {user?.name?.replace('Dr. ', '')}</h1>
          <p className="text-muted-foreground mt-1">ملخص نشاطك العيادي</p>
        </div>

        {loading ? (
          <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
            {[...Array(6)].map((_, i) => (
              <Card key={i}><CardContent className="p-6"><div className="animate-pulse h-16 bg-muted rounded" /></CardContent></Card>
            ))}
          </div>
        ) : error || !stats ? (
          <ErrorState message={error || undefined} onRetry={load} />
        ) : (
          <>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
              {cards.map((c) => {
                const inner = (
                  <CardContent className="p-6">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-sm text-muted-foreground">{c.label}</p>
                        <p className="text-3xl font-bold mt-2">{c.value}</p>
                      </div>
                      <div className="p-3 rounded-xl bg-primary/10 text-primary">{c.icon}</div>
                    </div>
                  </CardContent>
                );
                return c.href ? (
                  <Link key={c.label} href={c.href}><Card className="hover:border-primary/40 transition-colors cursor-pointer">{inner}</Card></Link>
                ) : (
                  <Card key={c.label}>{inner}</Card>
                );
              })}
            </div>

            <div className="grid md:grid-cols-2 gap-4">
              <Card>
                <CardHeader>
                  <CardTitle className="text-base flex items-center gap-2">
                    <ClipboardList className="h-4 w-4 text-primary" /> طابور كشوفات اليوم
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-sm text-muted-foreground mb-4">
                    تابع المرضى في الانتظار وابدأ الكشف بتسجيل الحضور من الاستقبال.
                  </p>
                  <Link href="/doctor/queue">
                    <Button size="sm">فتح الطابور</Button>
                  </Link>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="text-base flex items-center gap-2">
                    <UserRound className="h-4 w-4 text-primary" /> سجلات طبية
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-sm text-muted-foreground mb-4">
                    وثّق الزيارات والتشخيصات وأصدر الوصفات الطبية لمرضاك.
                  </p>
                  <Link href="/doctor/visits">
                    <Button size="sm" variant="outline">الزيارات والتقارير</Button>
                  </Link>
                </CardContent>
              </Card>
            </div>

            {/* ERP policy notice */}
            <Card className="border-dashed">
              <CardContent className="p-4 flex items-start gap-3">
                <Ban className="h-4 w-4 text-muted-foreground mt-0.5" />
                <p className="text-xs text-muted-foreground leading-relaxed">
                  ملاحظة نظامية: اعتماد المواعيد وإدارتها مسؤولية موظفي الاستقبال، وجداول الدوام تُدار من قبل إدارة المستشفى.
                  لأي تعديل على دوامك تواصل مع الإدارة.
                </p>
              </CardContent>
            </Card>
          </>
        )}
      </div>
    </DashboardLayout>
  );
}
