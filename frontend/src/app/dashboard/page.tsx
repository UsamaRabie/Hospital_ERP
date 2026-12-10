'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Calendar, Clock, User, FileText, Star, ArrowLeft, CheckCircle } from 'lucide-react';
import { DashboardLayout, getRoleHome } from '@/components/shared/DashboardLayout';
import { StatCard } from '@/components/shared/StatCard';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useAppDispatch, useAppSelector } from '@/hooks/redux';
import { setUser } from '@/store/slices/authSlice';
import { ensureSession } from '@/lib/session';
import { appointmentApi } from '@/lib/api';
import { formatArabicDate, formatTime12h, translateStatus, getStatusColor } from '@/lib/utils';
import { IAppointment } from '@/types';
import Link from 'next/link';
import { useHospitalNames } from '@/lib/useHospitalName';

/* ERP: patient-only home. Staff/doctor/admin roles have dedicated dashboards. */
export default function DashboardPage() {
  const { ar: hospitalName } = useHospitalNames();
  const { user } = useAppSelector((state) => state.auth);
  const dispatch = useAppDispatch();
  const router = useRouter();
  const [appointments, setAppointments] = useState<IAppointment[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) {
      /* restore a cookie session before treating the visitor as signed out */
      ensureSession().then((restored) => {
        if (restored) dispatch(setUser(restored as never));
        else router.push('/login');
      });
      return;
    }
    /* Every role with its own console goes to its own home. Without this a
       role the patient page does not know lands here and is bounced back to
       the same address, which renders nothing. */
    const home = getRoleHome(user.role);
    if (home !== '/dashboard') { router.push(home); return; }
    appointmentApi.getMyAppointments({ limit: '50' })
      .then((res) => setAppointments(res.data.appointments || []))
      .catch((error) => console.error(error))
      .finally(() => setLoading(false));
  }, [user, dispatch, router]);

  if (!user || getRoleHome(user.role) !== '/dashboard') {
    return <DashboardLayout allowedRoles={['patient']}><div /></DashboardLayout>;
  }

  const upcomingAppointments = appointments.filter((a) => a.status === 'confirmed' || a.status === 'pending' || a.status === 'checked_in' || a.status === 'in_consultation').slice(0, 5);
  const statsData = {
    upcoming: appointments.filter((a) => a.status === 'confirmed').length,
    completed: appointments.filter((a) => a.status === 'completed').length,
    pending: appointments.filter((a) => a.status === 'pending').length,
    cancelled: appointments.filter((a) => a.status === 'cancelled').length,
  };

  return (
    <DashboardLayout allowedRoles={['patient']}>
      <div className="space-y-8">
        <div><h1 className="text-3xl font-bold">لوحة التحكم</h1><p className="text-muted-foreground mt-1">مرحباً بك في منصة {hospitalName}</p></div>

        {(() => {
          if (user?.phone) return null;
          return (
            <Card className="border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/30">
              <CardContent className="p-3 flex items-center gap-3">
                <CheckCircle className="h-5 w-5 text-blue-600 dark:text-blue-400 shrink-0" />
                <p className="text-sm text-blue-700 dark:text-blue-300 flex-1">
                  أكمل بياناتك للحصول على أفضل تجربة. يرجى إضافة رقم الهاتف في الملف الشخصي.
                </p>
                <Link href="/profile">
                  <Button variant="outline" size="sm" className="border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/50 shrink-0">
                    إكمال
                  </Button>
                </Link>
              </CardContent>
            </Card>
          );
        })()}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard title="المواعيد المؤكدة" value={statsData.upcoming} icon={<Calendar className="h-6 w-6" />} className="border-r-4 border-blue-500" />
          <StatCard title="في الانتظار" value={statsData.pending} icon={<Clock className="h-6 w-6" />} className="border-r-4 border-yellow-500" />
          <StatCard title="مكتملة" value={statsData.completed} icon={<FileText className="h-6 w-6" />} className="border-r-4 border-green-500" />
          <StatCard title="ملغية" value={statsData.cancelled} icon={<Star className="h-6 w-6" />} className="border-r-4 border-red-500" />
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <Card className="lg:col-span-2">
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle>المواعيد القادمة</CardTitle>
              <Link href="/appointments"><Button variant="ghost" size="sm">عرض الكل <ArrowLeft className="h-4 w-4 mr-1" /></Button></Link>
            </CardHeader>
            <CardContent>
              {loading ? (
                <div className="space-y-4">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-20 w-full" />)}</div>
              ) : upcomingAppointments.length === 0 ? (
                <div className="text-center py-8 text-muted-foreground">
                  <Calendar className="h-12 w-12 mx-auto mb-3 opacity-50" />
                  <p>لا توجد مواعيد قادمة</p>
                  <Link href="/appointments/book"><Button className="mt-4" size="sm">احجز موعد</Button></Link>
                </div>
              ) : (
                <div className="space-y-3">
                  {upcomingAppointments.map((appointment) => {
                    const doctor = appointment.doctor as any;
                    return (
                      <div key={appointment._id} className="flex items-center gap-4 p-4 rounded-xl border hover:bg-muted/50 transition-colors">
                        <Avatar src={doctor?.user?.avatar} alt={doctor?.user?.name || 'طبيب'} fallback={(doctor?.user?.name || 'ط')[0]} />
                        <div className="flex-1 min-w-0">
                          <p className="font-medium truncate">د. {doctor?.user?.name || 'غير محدد'}</p>
                          <p className="text-sm text-muted-foreground">{doctor?.specialty} - {doctor?.clinicLocation}</p>
                          <div className="flex items-center gap-2 mt-1 text-xs text-muted-foreground">
                            <span>{formatArabicDate(appointment.date)}</span><span>•</span><span>{formatTime12h(appointment.startTime)}</span>
                          </div>
                        </div>
                        <Badge className={getStatusColor(appointment.status)}>{translateStatus(appointment.status)}</Badge>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>نشاط سريع</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              <Link href="/appointments/book"><Button className="w-full justify-start" variant="outline"><User className="h-4 w-4 ml-2" /> احجز موعد</Button></Link>
              <Link href="/appointments"><Button className="w-full justify-start" variant="outline"><Calendar className="h-4 w-4 ml-2" /> مواعيدي</Button></Link>
              <Link href="/prescriptions"><Button className="w-full justify-start" variant="outline"><FileText className="h-4 w-4 ml-2" /> وصفاتي الطبية</Button></Link>
              <Link href="/profile"><Button className="w-full justify-start" variant="outline"><User className="h-4 w-4 ml-2" /> الملف الشخصي</Button></Link>
            </CardContent>
          </Card>
        </div>
      </div>
    </DashboardLayout>
  );
}
