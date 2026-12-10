'use client';
import { DATE_LOCALE } from '@/lib/format';

import { useState, useEffect } from 'react';
import { Users, User, Calendar as CalendarIcon, Droplets } from 'lucide-react';
import { DashboardLayout } from '@/components/shared/DashboardLayout';
import { Card, CardContent } from '@/components/ui/card';
import { Avatar } from '@/components/ui/avatar';
import { Skeleton } from '@/components/ui/skeleton';
import { doctorApi } from '@/lib/api';
import { IAppointment } from '@/types';

export default function PatientsPage() {
  const [patients, setPatients] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    doctorApi.getAppointments({ limit: '100', status: 'completed' }).then((res) => {
      const unique: any[] = []; const seen = new Set();
      (res.data.appointments || []).forEach((appt: IAppointment) => {
        const p = (appt as any).patient;
        if (p && !seen.has(p._id)) { seen.add(p._id); unique.push(p); }
      });
      setPatients(unique);
    }).catch(console.error).finally(() => setLoading(false));
  }, []);

  return (
    <DashboardLayout allowedRoles={['doctor']}>
      <div className="space-y-6">
        <div><h1 className="text-3xl font-bold">المرضى</h1><p className="text-muted-foreground mt-1">قائمة المرضى الذين تعاملت معهم</p></div>
        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-32 rounded-xl" />)}</div>
        ) : patients.length === 0 ? (
          <div className="text-center py-16"><Users className="h-16 w-16 mx-auto mb-4 text-muted-foreground/50" /><h3 className="text-xl font-semibold">لا يوجد مرضى</h3></div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {patients.map((patient: any) => (
              <Card key={patient._id} className="card-hover"><CardContent className="p-6">
                <div className="flex items-center gap-4 mb-4"><Avatar src={patient.user?.avatar} alt={patient.user?.name} fallback={(patient.user?.name || 'م')[0]} size="lg" /><div><h3 className="font-semibold">{patient.user?.name || 'مريض'}</h3><p className="text-sm text-muted-foreground">{patient.user?.email}</p></div></div>
                <div className="space-y-2 text-sm text-muted-foreground">
                  {patient.gender && <p className="flex items-center gap-2"><User className="h-4 w-4" />{patient.gender}</p>}
                  {patient.bloodGroup && <p className="flex items-center gap-2"><Droplets className="h-4 w-4 text-red-500" />{patient.bloodGroup}</p>}
                  {patient.dateOfBirth && <p className="flex items-center gap-2"><CalendarIcon className="h-4 w-4" />{new Date(patient.dateOfBirth).toLocaleDateString(DATE_LOCALE)}</p>}
                </div>
                {patient.medicalHistory && patient.medicalHistory.length > 0 && <div className="mt-3 p-2 rounded-lg bg-muted text-xs"><span className="font-medium">أحدث تشخيص: </span>{patient.medicalHistory[patient.medicalHistory.length - 1]?.diagnosis}</div>}
              </CardContent></Card>
            ))}
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
