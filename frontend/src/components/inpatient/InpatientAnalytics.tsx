'use client';

import { useCallback, useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Select } from '@/components/ui/select';
import { inpatientApi, hospitalApi } from '@/lib/api';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';
import { useAppSelector } from '@/hooks/redux';
import toast from 'react-hot-toast';
import { BarChart3, BedDouble, Activity, LogOut, Building2 } from 'lucide-react';

interface WardOccupancy { wardCode?: string; name?: string; totalBeds?: number; occupiedBeds?: number; maintenanceBeds?: number; availableBeds?: number; occupancyRate?: number | null; }
interface Dashboard { asOf?: string; occupancy?: { wards?: WardOccupancy[]; totals?: { totalBeds?: number; occupiedBeds?: number; maintenanceBeds?: number; availableBeds?: number; occupancyRate?: number | null } }; admissions?: { total?: number; byType?: Record<string, number>; byPriority?: Record<string, number> }; discharges?: { total?: number; avgLengthOfStayDays?: number | null; byDisposition?: Record<string, number> }; census?: { totalActiveAdmissions?: number }; }

export default function InpatientAnalytics() {
  const user = useAppSelector((s) => s.auth.user);
  const canView = hasPermission(user?.permissions, PERMISSIONS.INPATIENT_ANALYTICS_VIEW) || hasPermission(user?.permissions, PERMISSIONS.INPATIENT_BILLING_VIEW);
  const [branches, setBranches] = useState<Array<{ _id: string; name: string }>>([]);
  const [branchId, setBranchId] = useState('');
  const [d, setD] = useState<Dashboard | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await inpatientApi.dashboard({ branchId: branchId || undefined });
      setD(res.data as Dashboard);
    } catch {
      toast.error('تعذر تحميل الإحصاءات');
    } finally {
      setLoading(false);
    }
  }, [branchId]);

  useEffect(() => {
    hospitalApi.getBranches().then((r) => setBranches(((r.data as { branches?: Array<{ _id: string; name: string }> }).branches) || [])).catch(() => undefined);
  }, []);

  useEffect(() => { void load(); }, [load]);

  if (!canView) return <p className="text-sm text-muted-foreground py-6 text-center">ليست لديك صلاحية الاطلاع على الإحصاءات</p>;

  const t = d?.occupancy?.totals;
  const pct = (n?: number | null) => (n == null ? '-' : `${Math.round(n * 100)}%`);

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="pt-4">
          <div className="flex flex-wrap items-center gap-3">
            <BarChart3 className="h-5 w-5 text-primary" />
            <Select label="" value={branchId} onChange={(e) => setBranchId(e.target.value)} options={[{ value: '', label: 'كل الفروع' }, ...branches.map((b) => ({ value: b._id, label: b.name }))]} />
          </div>
        </CardContent>
      </Card>

      {loading ? (
        <Card><CardContent className="py-10 text-center text-muted-foreground">جارٍ التحميل...</CardContent></Card>
      ) : (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {[
              { l: 'إشغال الأسرّة', v: pct(t?.occupancyRate), i: <BedDouble className="h-5 w-5" />, tint: 'text-primary' },
              { l: 'أسرة مشغولة', v: t?.occupiedBeds ?? 0, i: <BedDouble className="h-5 w-5" />, tint: 'text-rose-600' },
              { l: 'تنويمات', v: d?.admissions?.total ?? 0, i: <Activity className="h-5 w-5" />, tint: 'text-emerald-600' },
              { l: 'متوسط الإقامة (أيام)', v: d?.discharges?.avgLengthOfStayDays ?? '-', i: <LogOut className="h-5 w-5" />, tint: 'text-amber-600' },
            ].map((s) => (
              <Card key={s.l}>
                <CardContent className="py-4">
                  <div className={`${s.tint} mb-1`}>{s.i}</div>
                  <p className="text-2xl font-bold">{s.v}</p>
                  <p className="text-sm text-muted-foreground">{s.l}</p>
                </CardContent>
              </Card>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Card>
              <CardHeader><CardTitle className="text-base flex items-center gap-2"><Building2 className="h-4 w-4 text-primary" /> الإشغال حسب الجناح</CardTitle></CardHeader>
              <CardContent>
                <div className="space-y-2">
                  {(d?.occupancy?.wards || []).map((w) => (
                    <div key={w.wardCode || w.name} className="flex items-center justify-between text-sm">
                      <span>{w.name}</span>
                      <span className="text-muted-foreground">{w.occupiedBeds ?? 0}/{w.totalBeds ?? 0}</span>
                      <Badge variant={(w.occupancyRate ?? 0) > 0.75 ? 'destructive' : (w.occupancyRate ?? 0) > 0.5 ? 'outline' : 'success'}>{pct(w.occupancyRate)}</Badge>
                    </div>
                  ))}
                  {(d?.occupancy?.wards || []).length === 0 && <p className="text-sm text-muted-foreground py-4 text-center">لا توجد بيانات إشغال</p>}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader><CardTitle className="text-base flex items-center gap-2"><Activity className="h-4 w-4 text-primary" /> التنويمات حسب النوع</CardTitle></CardHeader>
              <CardContent>
                <div className="space-y-2">
                  {Object.entries(d?.admissions?.byType || {}).map(([k, v]) => (
                    <div key={k} className="flex items-center justify-between text-sm">
                      <span>{k}</span>
                      <Badge variant="outline">{v}</Badge>
                    </div>
                  ))}
                  {Object.keys(d?.admissions?.byType || {}).length === 0 && <p className="text-sm text-muted-foreground py-4 text-center">لا توجد تنويمات</p>}
                </div>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader><CardTitle className="text-base flex items-center gap-2"><LogOut className="h-4 w-4 text-primary" /> الخروج حسب الجهة</CardTitle></CardHeader>
            <CardContent>
              <div className="flex flex-wrap gap-2">
                {Object.entries(d?.discharges?.byDisposition || {}).map(([k, v]) => (
                  <Badge key={k} variant="outline" className="px-3 py-1">{k}: {v}</Badge>
                ))}
                {Object.keys(d?.discharges?.byDisposition || {}).length === 0 && <p className="text-sm text-muted-foreground">لا توجد بيانات خروج</p>}
              </div>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
