'use client';
import { NUMBER_LOCALE } from '@/lib/format';

import { useCallback, useEffect, useState } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';
import { useAppSelector } from '@/hooks/redux';
import { hrPhase15Api } from '@/lib/api';
import toast from 'react-hot-toast';
import { BarChart3, Users, CalendarCheck2, CalendarDays, Wallet, Clock, HandCoins } from 'lucide-react';

interface DashboardShape {
  workforce?: { total?: number; active?: number; onLeave?: number; suspended?: number; terminated?: number; inactive?: number; activeRate?: number };
  attendance?: { total?: number; present?: number; late?: number; absent?: number; halfDay?: number; offHoliday?: number; presenceRate?: number };
  leave?: { paidDays?: number; unpaidDays?: number; totalRequests?: number };
  payroll?: { periods?: number; netTotal?: number; grossTotal?: number; paidNet?: number; paidRecords?: number; overtimePaid?: number; advanceRecovered?: number };
  overtime?: { totalMinutes?: number; totalRequests?: number; approvedMinutes?: number; pending?: number; approved?: number; rejected?: number };
  advances?: { totalAmount?: number; approvedAmount?: number; totalRequests?: number };
}

function StatCard({ title, value, icon, hint }: { title: string; value: string; icon: React.ReactNode; hint?: string }) {
  return (
    <Card>
      <CardContent className="p-5">
        <div className="flex items-center justify-between">
          <p className="text-sm text-muted-foreground">{title}</p>
          <span className="text-muted-foreground/70">{icon}</span>
        </div>
        <p className="text-2xl font-bold mt-2">{value}</p>
        {hint ? <p className="text-xs text-muted-foreground mt-1">{hint}</p> : null}
      </CardContent>
    </Card>
  );
}

function SectionTitle({ icon, children }: { icon?: React.ReactNode; children: React.ReactNode }) {
  return (
    <h3 className="flex items-center gap-2 text-base font-semibold">
      {icon}{children}
    </h3>
  );
}

export default function HrAnalyticsDashboard() {
  const user = useAppSelector((s) => s.auth.user);
  const canView = hasPermission(user?.permissions, PERMISSIONS.HR_ANALYTICS_VIEW);

  const [data, setData] = useState<DashboardShape | null>(null);
  const [loading, setLoading] = useState(true);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await hrPhase15Api.hrDashboard({ from: from || undefined, to: to || undefined });
      setData((res.data as { dashboard?: DashboardShape }).dashboard || null);
    } catch {
      toast.error('تعذر تحميل لوحة التحليلات');
    } finally {
      setLoading(false);
    }
  }, [from, to]);

  useEffect(() => {
    if (canView) void load();
  }, [canView, load]);

  if (!canView) {
    return <p className="text-sm text-muted-foreground py-6 text-center">ليست لديك صلاحية للاطلاع على التحليلات</p>;
  }

  const w = data?.workforce || {};
  const a = data?.attendance || {};
  const l = data?.leave || {};
  const p = data?.payroll || {};
  const o = data?.overtime || {};
  const av = data?.advances || {};

  const fmt = (n?: number) => (typeof n === 'number' ? n.toLocaleString(NUMBER_LOCALE) : '—');
  const minToHr = (min?: number) => (typeof min === 'number' ? `${(min / 60).toFixed(1)} ساعة` : '—');

  return (
    <div className="space-y-6">
      <Card>
        <CardContent className="pt-6 flex flex-col sm:flex-row gap-3 items-end">
          <Input label="من" type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="sm:w-52" />
          <Input label="إلى" type="date" value={to} onChange={(e) => setTo(e.target.value)} className="sm:w-52" />
          <Button onClick={() => void load()} loading={loading}>تحديث</Button>
        </CardContent>
      </Card>

      {loading && !data ? (
        <p className="text-sm text-muted-foreground text-center py-10">جارٍ التحميل...</p>
      ) : (
        <>
          <section className="space-y-3">
            <SectionTitle icon={<Users className="h-4 w-4 text-primary" />}>القوى العاملة</SectionTitle>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <StatCard title="إجمالي الموظفين" value={fmt(w.total)} icon={<Users className="h-4 w-4" />} />
              <StatCard title="نشطون" value={fmt(w.active)} icon={<Users className="h-4 w-4" />} />
              <StatCard title="معدل النشاط" value={`${fmt(w.activeRate)}%`} icon={<Users className="h-4 w-4" />} />
              <StatCard title="إجازة / موقوف / منتهي" value={`${fmt(w.onLeave)} / ${fmt(w.suspended)} / ${fmt(w.terminated)}`} icon={<Users className="h-4 w-4" />} />
            </div>
          </section>

          <section className="space-y-3">
            <SectionTitle icon={<CalendarCheck2 className="h-4 w-4 text-primary" />}>الحضور والانصراف</SectionTitle>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <StatCard title="معدل الحضور" value={`${fmt(a.presenceRate)}%`} icon={<CalendarCheck2 className="h-4 w-4" />} />
              <StatCard title="حاضرون" value={fmt(a.present)} icon={<CalendarCheck2 className="h-4 w-4" />} />
              <StatCard title="متأخرون" value={fmt(a.late)} icon={<CalendarCheck2 className="h-4 w-4" />} />
              <StatCard title="غائبون" value={fmt(a.absent)} icon={<CalendarCheck2 className="h-4 w-4" />} />
            </div>
          </section>

          <section className="space-y-3">
            <SectionTitle icon={<CalendarDays className="h-4 w-4 text-primary" />}>الإجازات</SectionTitle>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
              <StatCard title="أيام مدفوعة" value={fmt(l.paidDays)} icon={<CalendarDays className="h-4 w-4" />} />
              <StatCard title="أيام غير مدفوعة" value={fmt(l.unpaidDays)} icon={<CalendarDays className="h-4 w-4" />} />
              <StatCard title="إجمالي الطلبات" value={fmt(l.totalRequests)} icon={<CalendarDays className="h-4 w-4" />} />
            </div>
          </section>

          <section className="space-y-3">
            <SectionTitle icon={<Wallet className="h-4 w-4 text-primary" />}>الرواتب</SectionTitle>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <StatCard title="صافي الرواتب" value={fmt(p.netTotal)} icon={<Wallet className="h-4 w-4" />} />
              <StatCard title="المدفوع فعلياً" value={fmt(p.paidNet)} icon={<Wallet className="h-4 w-4" />} hint={`${fmt(p.paidRecords)} قيد مدفوع`} />
              <StatCard title="عمل إضافي مدفوع" value={fmt(p.overtimePaid)} icon={<Wallet className="h-4 w-4" />} />
              <StatCard title="سلف محصلة" value={fmt(p.advanceRecovered)} icon={<Wallet className="h-4 w-4" />} />
            </div>
          </section>

          <section className="space-y-3">
            <SectionTitle icon={<Clock className="h-4 w-4 text-primary" />}>العمل الإضافي</SectionTitle>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <StatCard title="دقائق معتمدة" value={minToHr(o.approvedMinutes)} icon={<Clock className="h-4 w-4" />} />
              <StatCard title="طلبات معلقة" value={fmt(o.pending)} icon={<Clock className="h-4 w-4" />} />
              <StatCard title="طلبات معتمدة" value={fmt(o.approved)} icon={<Clock className="h-4 w-4" />} />
              <StatCard title="طلبات مرفوضة" value={fmt(o.rejected)} icon={<Clock className="h-4 w-4" />} />
            </div>
          </section>

          <section className="space-y-3">
            <SectionTitle icon={<HandCoins className="h-4 w-4 text-primary" />}>السلف</SectionTitle>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
              <StatCard title="مبلغ معتمد" value={fmt(av.approvedAmount)} icon={<HandCoins className="h-4 w-4" />} />
              <StatCard title="إجمالي المبالغ" value={fmt(av.totalAmount)} icon={<HandCoins className="h-4 w-4" />} />
              <StatCard title="إجمالي الطلبات" value={fmt(av.totalRequests)} icon={<HandCoins className="h-4 w-4" />} />
            </div>
          </section>

          <p className="flex items-center gap-2 text-xs text-muted-foreground"><BarChart3 className="h-4 w-4" /> بيانات إجمالية للفترة المحددة - قياسات قراءة فقط</p>
        </>
      )}
    </div>
  );
}
