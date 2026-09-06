'use client';

import { useState, useEffect } from 'react';
import { CalendarDays, Clock, Info } from 'lucide-react';
import { DashboardLayout } from '@/components/shared/DashboardLayout';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { doctorApi } from '@/lib/api';

export const dynamic = 'force-dynamic';

const DAY_LABELS: Record<string, string> = {
  saturday: 'السبت', sunday: 'الأحد', monday: 'الإثنين',
  tuesday: 'الثلاثاء', wednesday: 'الأربعاء', thursday: 'الخميس', friday: 'الجمعة',
};

interface DaySchedule {
  day: string;
  isWorking: boolean;
  slots: { startTime: string; endTime: string; isAvailable: boolean; isBooked?: boolean }[];
}

export default function SchedulePage() {
  const [schedule, setSchedule] = useState<DaySchedule[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    doctorApi.getWeeklyView()
      .then((res) => setSchedule(res.data.schedule || res.data.weeklyView || []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <DashboardLayout allowedRoles={['doctor']}>
        <div className="space-y-6">
          <div className="h-8 w-48 bg-muted rounded animate-pulse" />
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {[1, 2, 3, 4, 5, 6, 7].map((i) => <Skeleton key={i} className="h-40 rounded-2xl" />)}
          </div>
        </div>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout allowedRoles={['doctor']}>
      <div className="space-y-6">
        <div className="flex items-center justify-between flex-wrap gap-4">
          <div>
            <h1 className="text-2xl font-bold flex items-center gap-2"><CalendarDays className="h-6 w-6 text-primary" /> جدولي الأسبوعي</h1>
            <p className="text-muted-foreground mt-1 text-sm">أوقات دوامك المعتمدة من إدارة المستشفى</p>
          </div>
        </div>

        <Card className="border-blue-200 dark:border-blue-900 bg-blue-50 dark:bg-blue-950/30">
          <CardContent className="p-4 flex items-start gap-2 text-sm text-blue-800 dark:text-blue-300">
            <Info className="h-4 w-4 mt-0.5 shrink-0" />
            <p>لا يمكن للأطباء تعديل جداولهم بأنفسهم. لطلب تعديل الدوام أو الإجازات، يرجى التواصل مع إدارة المستشفى.</p>
          </CardContent>
        </Card>

        {schedule.length === 0 ? (
          <Card><CardContent className="p-10 text-center text-muted-foreground">لم يتم إعداد جدول دوام بعد — تواصل مع الإدارة</CardContent></Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {schedule.map((day) => (
              <Card key={day.day} className={!day.isWorking ? 'opacity-60' : ''}>
                <CardHeader className="pb-2">
                  <CardTitle className="text-base flex items-center justify-between">
                    <span>{DAY_LABELS[day.day] || day.day}</span>
                    <Badge variant={day.isWorking ? 'default' : 'outline'}>
                      {day.isWorking ? 'دوام' : 'راحة'}
                    </Badge>
                  </CardTitle>
                </CardHeader>
                {day.isWorking && (
                  <CardContent className="space-y-1.5">
                    {(day.slots || []).length === 0 ? (
                      <p className="text-xs text-muted-foreground">لا توجد فترات محددة</p>
                    ) : (
                      (day.slots || []).map((slot, i) => (
                        <div key={i} className="flex items-center justify-between text-xs p-2 bg-muted/50 rounded-lg">
                          <span className="flex items-center gap-1" dir="ltr">
                            <Clock className="h-3 w-3" /> {slot.startTime} - {slot.endTime}
                          </span>
                          <Badge variant={slot.isAvailable ? 'outline' : 'default'} className="text-[10px] px-1.5 py-0">
                            {slot.isBooked ? 'محجوز' : slot.isAvailable ? 'متاح' : 'مغلق'}
                          </Badge>
                        </div>
                      ))
                    )}
                  </CardContent>
                )}
              </Card>
            ))}
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
