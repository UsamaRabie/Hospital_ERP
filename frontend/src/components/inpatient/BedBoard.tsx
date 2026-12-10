'use client';

import { useCallback, useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Modal } from '@/components/ui/modal';
import { Input } from '@/components/ui/input';
import { inpatientApi } from '@/lib/api';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';
import { useAppSelector } from '@/hooks/redux';
import toast from 'react-hot-toast';
import { BedDouble, Wrench } from 'lucide-react';

interface BedRow { id: string; bedNumber: string; bedType?: string; status: string; currentAdmission?: string | null; }
interface RoomRow { id: string; roomNumber: string; roomType?: string; capacity: number; beds: BedRow[]; occupied: number; }
interface WardBoard { id: string; wardCode: string; name: string; nameAr?: string; wardType: string; floor?: number; active: boolean; stats: { totalBeds: number; availableBeds: number; occupiedBeds: number; maintenanceBeds: number }; rooms: RoomRow[]; }

export default function BedBoard() {
  const user = useAppSelector((s) => s.auth.user);
  const canManage = hasPermission(user?.permissions, PERMISSIONS.INPATIENT_BED_MANAGE);

  const [board, setBoard] = useState<WardBoard[]>([]);
  const [loading, setLoading] = useState(true);
  const [bedTarget, setBedTarget] = useState<null | { id: string; label: string; status: string }>(null);
  const [reason, setReason] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await inpatientApi.availability();
      /* /inpatient/beds answers { success, items, pagination } */
      const payload = res.data as WardBoard[] | { items?: WardBoard[] };
      setBoard(Array.isArray(payload) ? payload : payload.items || []);
    } catch {
      toast.error('تعذر تحميل لوحة الأسرّة');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const setStatus = async (status: string) => {
    if (!bedTarget) return;
    try {
      if (status === 'available') {
        await inpatientApi.setBedStatus(bedTarget.id, 'available');
      } else {
        await inpatientApi.setBedStatus(bedTarget.id, status, reason || undefined);
      }
      toast.success('تم تحديث حالة السرير');
      setBedTarget(null);
      setReason('');
      void load();
    } catch {
      toast.error('تعذر تحديث حالة السرير');
    }
  };

  const total = board.reduce((s, w) => s + w.stats.totalBeds, 0);
  const available = board.reduce((s, w) => s + w.stats.availableBeds, 0);
  const occupied = board.reduce((s, w) => s + w.stats.occupiedBeds, 0);
  const maintenance = board.reduce((s, w) => s + w.stats.maintenanceBeds, 0);

  const badgeOf = (status: string) =>
    status === 'occupied' ? 'destructive' : status === 'available' ? 'default' : 'outline';

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { label: 'إجمالي الأسرّة', value: total, tint: 'text-foreground' },
          { label: 'متاح', value: available, tint: 'text-emerald-600' },
          { label: 'مشغول', value: occupied, tint: 'text-rose-600' },
          { label: 'صيانة/محظور', value: maintenance, tint: 'text-amber-600' },
        ].map((s) => (
          <Card key={s.label}>
            <CardContent className="py-4 text-center">
              <p className={`text-3xl font-bold ${s.tint}`}>{s.value}</p>
              <p className="text-sm text-muted-foreground mt-1">{s.label}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      {loading ? (
        <Card><CardContent className="py-10 text-center text-muted-foreground">جارٍ تحميل لوحة الأسرّة...</CardContent></Card>
      ) : (
        board.map((w) => (
          <Card key={w.id}>
            <CardHeader className="flex flex-row items-center justify-between space-y-0">
              <CardTitle className="flex items-center gap-2 text-lg">
                <BedDouble className="h-5 w-5 text-primary" /> {w.name}
                <span className="font-mono text-xs text-muted-foreground">{w.wardCode}</span>
              </CardTitle>
              <div className="flex gap-2 text-xs">
                <Badge variant="default">متاح {w.stats.availableBeds}</Badge>
                <Badge variant="destructive">مشغول {w.stats.occupiedBeds}</Badge>
                <Badge variant="outline">صيانة {w.stats.maintenanceBeds}</Badge>
              </div>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {w.rooms.map((r) => (
                  <div key={r.id} className="rounded-lg border border-border/60 p-3">
                    <div className="flex items-center justify-between mb-2">
                      <p className="font-mono text-sm font-semibold">غرفة {r.roomNumber}</p>
                      <span className="text-xs text-muted-foreground">{r.occupied}/{r.capacity} مشغول</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {r.beds.map((b) => (
                        <div key={b.id} className="flex items-center gap-1">
                          <Badge variant={badgeOf(b.status)} className="gap-1">
                            {b.bedNumber}
                          </Badge>
                          {canManage && b.status !== 'occupied' && (
                            <button
                              className="rounded p-0.5 text-muted-foreground hover:text-primary"
                              onClick={() => { setBedTarget({ id: b.id, label: `${b.bedNumber} - غرفة ${r.roomNumber}`, status: b.status }); setReason(''); }}
                              title="تغيير الحالة"
                            >
                              <Wrench className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        ))
      )}

      <Modal
        isOpen={!!bedTarget}
        onClose={() => setBedTarget(null)}
        title={`تغيير حالة السرير ${bedTarget?.label ?? ''}`}
        size="sm"
      >
        {bedTarget && (
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">الحالة الحالية: <Badge variant={badgeOf(bedTarget.status)}>{bedTarget.status}</Badge></p>
            <Input label="سبب الصيانة/الحجز" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="اختياري" />
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="ghost" onClick={() => setBedTarget(null)}>إلغاء</Button>
              {bedTarget.status !== 'available' && <Button variant="success" onClick={() => void setStatus('available')}>إتاحة</Button>}
              {bedTarget.status !== 'maintenance' && <Button variant="outline" onClick={() => void setStatus('maintenance')}>صيانة</Button>}
              {bedTarget.status !== 'blocked' && <Button variant="destructive" onClick={() => void setStatus('blocked')}>محظور</Button>}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
