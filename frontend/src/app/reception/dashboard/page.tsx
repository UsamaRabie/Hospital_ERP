'use client';

import { useEffect, useState } from 'react';
import { DashboardLayout } from '@/components/shared/DashboardLayout';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { dashboardApi } from '@/lib/api';
import Link from 'next/link';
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

  useEffect(() => {
    dashboardApi.getSummary()
      .then((res) => setSummary(res.data.dashboard))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const cards = [
    { label: 'Ù…ÙˆØ§Ø¹ÙŠØ¯ Ø§Ù„ÙŠÙˆÙ…', value: summary?.today?.appointments ?? 0, icon: <CalendarClock className="h-5 w-5" />, href: '/reception/appointments' },
    { label: 'Ø¨Ø§Ù†ØªØ¸Ø§Ø± Ø§Ù„Ø§Ø¹ØªÙ…Ø§Ø¯', value: summary?.today?.awaitingApproval ?? 0, icon: <Hourglass className="h-5 w-5" />, href: '/reception/appointments?status=pending' },
    { label: 'Ø­Ø¶ÙˆØ± Ù…Ø³Ø¬Ù„', value: summary?.today?.checkedIn ?? 0, icon: <DoorOpen className="h-5 w-5" /> },
    { label: 'Ù‚ÙŠØ¯ Ø§Ù„ÙƒØ´Ù', value: summary?.today?.waiting ?? 0, icon: <InConsultation className="h-5 w-5" /> },
    { label: 'Ø²ÙŠØ§Ø±Ø§Øª Ù…ÙƒØªÙ…Ù„Ø©', value: summary?.today?.completed ?? 0, icon: <CheckCircle2 className="h-5 w-5" />, href: '/reception/appointments?status=completed' },
    { label: 'Ù„Ù… ÙŠØ­Ø¶Ø±', value: summary?.today?.noShow ?? 0, icon: <UserX className="h-5 w-5" />, href: '/reception/appointments?status=no_show' },
    { label: 'Ù…Ù„ØºØ§Ø© Ø§Ù„ÙŠÙˆÙ…', value: summary?.today?.cancelled ?? 0, icon: <XCircle className="h-5 w-5" />, href: '/reception/appointments?status=cancelled' },
    { label: 'Ø­Ø¬ÙˆØ²Ø§Øª Ø£ÙˆÙ†Ù„Ø§ÙŠÙ†', value: summary?.today?.onlineBookings ?? 0, icon: <Globe2 className="h-5 w-5" /> },
    { label: 'Ø¥Ø¬Ù…Ø§Ù„ÙŠ Ø§Ù„Ù…Ø±Ø¶Ù‰', value: summary?.totals?.patients ?? 0, icon: <Users className="h-5 w-5" />, href: '/reception/patients' },
    { label: 'Ø£Ø·Ø¨Ø§Ø¡ Ù†Ø´Ø·ÙˆÙ†', value: summary?.totals?.activeDoctors ?? 0, icon: <Stethoscope className="h-5 w-5" />, href: '/admin/doctors' },
  ];

  return (
    <DashboardLayout allowedRoles={['receptionist', 'nurse']}>
      <div className="space-y-8">
        <div>
          <h1 className="text-2xl font-bold">Ù„ÙˆØ­Ø© Ø§Ù„Ø§Ø³ØªÙ‚Ø¨Ø§Ù„</h1>
          <p className="text-muted-foreground mt-1">Ø¥Ø¯Ø§Ø±Ø© Ø§Ù„Ø­Ø¬ÙˆØ²Ø§Øª ÙˆØ­Ø¶ÙˆØ± Ø§Ù„Ù…Ø±Ø¶Ù‰</p>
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
              <Link href="/reception/book"><Button>Ø­Ø¬Ø² Ù…ÙˆØ¹Ø¯ Ø¬Ø¯ÙŠØ¯</Button></Link>
              <Link href="/reception/patients"><Button variant="outline">ØªØ³Ø¬ÙŠÙ„ Ù…Ø±ÙŠØ¶ Ø¬Ø¯ÙŠØ¯</Button></Link>
            </div>
          </>
        )}
      </div>
    </DashboardLayout>
  );
}
