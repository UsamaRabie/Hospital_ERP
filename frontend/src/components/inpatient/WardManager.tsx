'use client';

import { useCallback, useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Modal } from '@/components/ui/modal';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import Pagination, { PaginationState } from '@/components/shared/Pagination';
import { inpatientApi, hospitalApi } from '@/lib/api';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';
import { useAppSelector } from '@/hooks/redux';
import toast from 'react-hot-toast';
import { Building2, PlusCircle, BedDouble, DoorOpen } from 'lucide-react';

interface WardRow {
  _id: string;
  wardCode: string;
  name: string;
  wardType: string;
  floor?: number;
  active: boolean;
  stats?: { roomCount?: number; bedCount?: number; availableBeds?: number; occupiedBeds?: number };
  rooms?: Array<{ _id: string; roomNumber: string; capacity: number; roomType?: string; status: string; beds?: Array<{ _id: string; bedNumber: string; status: string }> }>;
}

export default function WardManager() {
  const user = useAppSelector((s) => s.auth.user);
  const canManage = hasPermission(user?.permissions, PERMISSIONS.INPATIENT_BED_MANAGE);
  const canView = hasPermission(user?.permissions, PERMISSIONS.INPATIENT_BED_VIEW) || hasPermission(user?.permissions, PERMISSIONS.INPATIENT_VIEW);

  const [branches, setBranches] = useState<Array<{ _id: string; name: string }>>([]);
  const [branchId, setBranchId] = useState('');
  const [wards, setWards] = useState<WardRow[]>([]);
  const [pageState, setPageState] = useState<PaginationState>({ page: 1, pages: 1, total: 0 });
  const [loading, setLoading] = useState(true);

  const [wardModal, setWardModal] = useState<null | { ward?: WardRow }>(null);
  const [wardForm, setWardForm] = useState({ wardCode: '', name: '', wardType: 'general', floor: 1 });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await inpatientApi.wards({ branchId: branchId || undefined, page: pageState.page, limit: 10 });
      const d = res.data as { items?: WardRow[]; pagination?: PaginationState };
      setWards(d.items || []);
      if (d.pagination) setPageState(d.pagination);
    } catch {
      toast.error('تعذر تحميل الأجنحة');
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [branchId, pageState.page]);

  useEffect(() => {
    hospitalApi.getBranches().then((r) => setBranches(((r.data as { branches?: Array<{ _id: string; name: string }> }).branches) || [])).catch(() => undefined);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (!canView) {
    return <p className="text-sm text-muted-foreground py-6 text-center">ليست لديك صلاحية للاطلاع على هيكل التنويم</p>;
  }

  const submitWard = async () => {
    if (!wardForm.wardCode.trim() || !wardForm.name.trim()) return toast.error('رمز واسم الجناح مطلوبان');
    if (!branchId) return toast.error('اختر الفرع أولاً');
    try {
      if (wardModal?.ward) {
        await inpatientApi.updateWard(wardModal.ward._id, { name: wardForm.name, wardType: wardForm.wardType, floor: wardForm.floor });
        toast.success('تم تحديث الجناح');
      } else {
        await inpatientApi.createWard({ wardCode: wardForm.wardCode, name: wardForm.name, branch: branchId, wardType: wardForm.wardType, floor: wardForm.floor });
        toast.success('تم إنشاء الجناح');
      }
      setWardModal(null);
      void load();
    } catch {
      toast.error('تعذر حفظ الجناح');
    }
  };

  const toggleWard = async (w: WardRow) => {
    try {
      await inpatientApi.setWardActive(w._id, !w.active);
      toast.success('تم تحديث حالة الجناح');
      void load();
    } catch {
      toast.error('تعذر تحديث الجناح');
    }
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <CardTitle className="flex items-center gap-2 text-lg"><Building2 className="h-5 w-5 text-primary" /> الأجنحة</CardTitle>
          <div className="flex items-center gap-2">
            <Select
              label=""
              value={branchId}
              onChange={(e) => { setBranchId(e.target.value); setPageState((p) => ({ ...p, page: 1 })); }}
              options={[{ value: '', label: 'جميع الفروع' }, ...branches.map((b) => ({ value: b._id, label: b.name }))]}
            />
            {canManage && (
              <Button size="sm" onClick={() => { setWardForm({ wardCode: '', name: '', wardType: 'general', floor: 1 }); setWardModal({}); }}>
                <PlusCircle className="h-4 w-4 ml-1" /> جناح جديد
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {loading ? (
              <p className="col-span-full text-center py-8 text-muted-foreground">جارٍ التحميل...</p>
            ) : wards.length === 0 ? (
              <p className="col-span-full text-center py-8 text-muted-foreground">لا توجد أجنحة</p>
            ) : (
              wards.map((w) => (
                <Card key={w._id} className="border-border/60">
                  <CardContent className="p-4">
                    <div className="flex items-start justify-between gap-2 mb-2">
                      <div>
                        <p className="font-semibold flex items-center gap-2">
                          {w.name} <span className="font-mono text-xs text-muted-foreground">{w.wardCode}</span>
                        </p>
                        <p className="text-xs text-muted-foreground">النوع: {w.wardType} {w.floor ? `| الطابق ${w.floor}` : ''}</p>
                      </div>
                      <Badge variant={w.active ? 'default' : 'outline'}>{w.active ? 'نشط' : 'موقوف'}</Badge>
                    </div>
                    <div className="grid grid-cols-4 gap-2 text-center my-2">
                      <div className="rounded-lg bg-muted/50 py-2"><p className="text-lg font-bold">{w.stats?.roomCount ?? 0}</p><p className="text-[11px] text-muted-foreground">غرف</p></div>
                      <div className="rounded-lg bg-muted/50 py-2"><p className="text-lg font-bold">{w.stats?.bedCount ?? 0}</p><p className="text-[11px] text-muted-foreground">أسرّة</p></div>
                      <div className="rounded-lg bg-emerald-50 py-2 text-emerald-700"><p className="text-lg font-bold">{w.stats?.availableBeds ?? 0}</p><p className="text-[11px]">متاح</p></div>
                      <div className="rounded-lg bg-rose-50 py-2 text-rose-700"><p className="text-lg font-bold">{w.stats?.occupiedBeds ?? 0}</p><p className="text-[11px]">مشغول</p></div>
                    </div>
                    {canManage && (
                      <div className="flex gap-2 mt-1">
                        <Button size="sm" variant="outline" onClick={() => { setWardForm({ wardCode: w.wardCode, name: w.name, wardType: w.wardType || 'general', floor: w.floor || 1 }); setWardModal({ ward: w }); }}>
                          تعديل
                        </Button>
                        <Button size="sm" variant={w.active ? 'destructive' : 'success'} onClick={() => void toggleWard(w)}>
                          {w.active ? 'إيقاف' : 'تفعيل'}
                        </Button>
                      </div>
                    )}
                  </CardContent>
                </Card>
              ))
            )}
          </div>
          <div className="mt-4"><Pagination {...pageState} onChange={(page) => setPageState((p) => ({ ...p, page }))} label="جناح" /></div>
        </CardContent>
      </Card>

      <Modal isOpen={!!wardModal} onClose={() => setWardModal(null)} title={wardModal?.ward ? 'تعديل جناح' : 'جناح جديد'}>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Input label="رمز الجناح *" value={wardForm.wardCode} onChange={(e) => setWardForm({ ...wardForm, wardCode: e.target.value })} />
          <Input label="اسم الجناح *" value={wardForm.name} onChange={(e) => setWardForm({ ...wardForm, name: e.target.value })} />
          <Select
            label="نوع الجناح"
            value={wardForm.wardType}
            onChange={(e) => setWardForm({ ...wardForm, wardType: e.target.value })}
            options={[
              { value: 'general', label: 'عام' },
              { value: 'surgical', label: 'جراحي' },
              { value: 'pediatric', label: 'أطفال' },
              { value: 'maternity', label: 'ولادة' },
              { value: 'icu', label: 'عناية مركزة' },
              { value: 'isolation', label: 'عزل' },
              { value: 'other', label: 'أخرى' },
            ]}
          />
          <Input label="الطابق" type="number" value={String(wardForm.floor)} onChange={(e) => setWardForm({ ...wardForm, floor: Number(e.target.value) })} />
        </div>
        <div className="flex justify-end gap-2 mt-4">
          <Button variant="outline" onClick={() => setWardModal(null)}>إلغاء</Button>
          <Button onClick={() => void submitWard()}>حفظ</Button>
        </div>
      </Modal>

      <RoomBedManager canManage={canManage} refreshKey={wards.length} />
    </div>
  );
}

function RoomBedManager({ canManage, refreshKey }: { canManage: boolean; refreshKey: number }) {
  const [rooms, setRooms] = useState<WardRow['rooms']>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await inpatientApi.rooms({ limit: 100 });
      setRooms((res.data as { items?: WardRow['rooms'] }).items || []);
    } catch {
      toast.error('تعذر تحميل الغرف');
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshKey]);

  useEffect(() => { void load(); }, [load]);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-lg"><DoorOpen className="h-5 w-5 text-primary" /> الغرف والأسرّة</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-right text-muted-foreground border-b">
                <th className="py-2 px-3">الغرفة</th>
                <th className="py-2 px-3">السعة</th>
                <th className="py-2 px-3">الأسرّة</th>
                <th className="py-2 px-3">الحالة</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={4} className="py-8 text-center text-muted-foreground">جارٍ التحميل...</td></tr>
              ) : rooms!.length === 0 ? (
                <tr><td colSpan={4} className="py-8 text-center text-muted-foreground">لا توجد غرف</td></tr>
              ) : (
                rooms!.map((r) => (
                  <tr key={r._id} className="border-b last:border-0 hover:bg-muted/40">
                    <td className="py-2 px-3 font-mono text-xs">{r.roomNumber}</td>
                    <td className="py-2 px-3">{r.capacity}</td>
                    <td className="py-2 px-3">
                      <div className="flex flex-wrap gap-1">
                        {(r.beds || []).map((b) => (
                          <Badge key={b._id} variant={b.status === 'available' ? 'default' : b.status === 'occupied' ? 'destructive' : 'outline'}>
                            <BedDouble className="h-3 w-3 ml-1" /> {b.bedNumber}: {b.status}
                          </Badge>
                        ))}
                      </div>
                    </td>
                    <td className="py-2 px-3"><Badge variant={r.status === 'active' ? 'default' : 'outline'}>{r.status}</Badge></td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}
