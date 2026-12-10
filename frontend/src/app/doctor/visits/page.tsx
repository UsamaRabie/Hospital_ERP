'use client';
import { DATE_LOCALE } from '@/lib/format';

import { useEffect, useState } from 'react';
import { DashboardLayout } from '@/components/shared/DashboardLayout';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { visitApi } from '@/lib/api';
import { formatArabicDate } from '@/lib/utils';
import { Stethoscope, ClipboardList } from 'lucide-react';

export default function DoctorVisitsPage() {
  const [visits, setVisits] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<any>(null);

  useEffect(() => {
    /* /visits/my answers the patient portal; this is the doctor's own list */
    visitApi.getDoctorVisits({ limit: 50 })
      .then((res) => setVisits(res.data.visits || []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  return (
    <DashboardLayout allowedRoles={['doctor']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><Stethoscope className="h-6 w-6 text-primary" /> الزيارات والتقارير</h1>
          <p className="text-muted-foreground mt-1 text-sm">سجل الكشوفات التي قمت بها</p>
        </div>

        {loading ? (
          <Card><CardContent className="p-10 text-center"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto" /></CardContent></Card>
        ) : visits.length === 0 ? (
          <Card><CardContent className="p-10 text-center text-muted-foreground">لا توجد زيارات مسجلة بعد — سجّل الكشوفات من طابور المرضى</CardContent></Card>
        ) : (
          <div className="space-y-3">
            {visits.map((v: any) => (
              <Card key={v._id} className="hover:border-primary/40 transition-colors cursor-pointer" >
                <CardContent className="p-4" onClick={() => setSelected(selected?._id === v._id ? null : v)}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <ClipboardList className="h-4 w-4 text-primary shrink-0" />
                        <p className="font-semibold">{(v.patient as any)?.user?.name || 'مريض'}</p>
                        {(v.patient as any)?.mrn && (
                          <span className="text-xs text-muted-foreground" dir="ltr">{(v.patient as any).mrn}</span>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground mt-1">{formatArabicDate(v.visitDate)} • زيارة رقم {v.visitNumber}</p>
                    </div>
                    {v.appointment && (
                      <Badge variant="outline">{formatArabicDate((v.appointment as any)?.date)}</Badge>
                    )}
                  </div>

                  {selected?._id === v._id && (
                    <div className="mt-4 pt-4 border-t space-y-2 text-sm">
                      <p><span className="font-medium text-muted-foreground">الشكوى:</span> {v.chiefComplaint}</p>
                      {v.diagnosis && <p><span className="font-medium text-muted-foreground">التشخيص:</span> {v.diagnosis}</p>}
                      {v.treatmentPlan && <p><span className="font-medium text-muted-foreground">خطة العلاج:</span> {v.treatmentPlan}</p>}
                      {v.followUpDate && (
                        <p><span className="font-medium text-muted-foreground">موعد المراجعة:</span> {new Date(v.followUpDate).toLocaleDateString(DATE_LOCALE)}</p>
                      )}
                      {v.notes && <p className="text-muted-foreground">{v.notes}</p>}
                    </div>
                  )}
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
