'use client';
import { DATE_LOCALE } from '@/lib/format';

import { useEffect, useState } from 'react';
import { DashboardLayout } from '@/components/shared/DashboardLayout';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { prescriptionApi } from '@/lib/api';
import { Pill } from 'lucide-react';

export default function MyPrescriptionsPage() {
  const [prescriptions, setPrescriptions] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    prescriptionApi.getMy()
      .then((res) => setPrescriptions(res.data.prescriptions || []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  return (
    <DashboardLayout allowedRoles={['patient']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><Pill className="h-6 w-6 text-primary" /> وصفاتي الطبية</h1>
          <p className="text-muted-foreground mt-1 text-sm">جميع الوصفات الصادرة من أطبائك</p>
        </div>

        {loading ? (
          <Card><CardContent className="p-10 text-center"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto" /></CardContent></Card>
        ) : prescriptions.length === 0 ? (
          <Card><CardContent className="p-10 text-center text-muted-foreground">لا توجد وصفات طبية بعد</CardContent></Card>
        ) : (
          <div className="space-y-4">
            {prescriptions.map((rx: any) => (
              <Card key={rx._id}>
                <CardContent className="p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-semibold">د. {(rx.doctor as any)?.user?.name || 'طبيب'}</p>
                      <p className="text-xs text-muted-foreground">{new Date(rx.createdAt).toLocaleDateString(DATE_LOCALE)}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      {rx.isCancelled && (
                        <span className="px-2.5 py-1 rounded-full text-xs font-medium bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300">
                          ملغاة{rx.cancelReason ? ` — ${rx.cancelReason}` : ''}
                        </span>
                      )}
                      {rx.notifiedVia?.includes('telegram') && (
                        <Badge variant="outline">أُرسلت عبر تيليجرام</Badge>
                      )}
                    </div>
                  </div>
                  <div className="space-y-2">
                    {rx.items?.map((item: any, i: number) => (
                      <div key={i} className="p-3 bg-muted/50 rounded-lg text-sm">
                        <p className="font-semibold">💊 {item.medication}</p>
                        <p className="text-muted-foreground mt-1 text-xs">
                          {[item.dosage && `الجرعة: ${item.dosage}`, item.frequency, item.duration].filter(Boolean).join(' • ')}
                        </p>
                        {item.instructions && <p className="text-muted-foreground text-xs mt-0.5">{item.instructions}</p>}
                      </div>
                    ))}
                  </div>
                  {rx.notes && <p className="text-xs text-muted-foreground border-t pt-2">📝 {rx.notes}</p>}
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
