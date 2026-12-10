'use client';
import { DATE_LOCALE } from '@/lib/format';

import { useCallback, useEffect, useState } from 'react';
import { DashboardLayout } from '@/components/shared/DashboardLayout';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Modal } from '@/components/ui/modal';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { doctorAdminApi, doctorApi } from '@/lib/api';
import { useAppSelector } from '@/hooks/redux';
import { hasAnyPermission, PERMISSIONS } from '@/lib/permissions';
import toast from 'react-hot-toast';
import { CalendarOff, PlusCircle, Trash2 } from 'lucide-react';

const typeLabels: Record<string, string> = {
  leave: 'إجازة',
  vacation: 'أجازة سنوية',
  disabled_date: 'تعطيل يوم',
  temp_schedule: 'جدول مؤقت',
};

export default function AdminLeavesPage() {
  const user = useAppSelector((s) => s.auth.user);
  const canManage = hasAnyPermission(user?.permissions, [PERMISSIONS.DOCTORS_LEAVE_MANAGE]);

  const [leaves, setLeaves] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const [createOpen, setCreateOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [doctors, setDoctors] = useState<any[]>([]);
  const [form, setForm] = useState({ doctorId: '', type: 'leave', startDate: '', endDate: '', reason: '' });
  const [lastAffected, setLastAffected] = useState<any[] | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    doctorAdminApi.getLeaves()
      .then((res) => setLeaves(res.data.exceptions || res.data.leaves || []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    doctorApi.getAll({ limit: 100 })
      .then((res) => setDoctors(res.data.doctors || []))
      .catch(() => {});
  }, []);

  const submitCreate = async () => {
    if (!form.doctorId || !form.startDate || !form.endDate) {
      toast.error('أكمل الحقول المطلوبة');
      return;
    }
    setSaving(true);
    try {
      const res = await doctorAdminApi.createLeave(form);
      toast.success(`تم تسجيل الإجازة — ${res.data.affectedAppointments?.length || 0} موعد متأثر`);
      setLastAffected(res.data.affectedAppointments || []);
      setCreateOpen(false);
      setForm({ doctorId: '', type: 'leave', startDate: '', endDate: '', reason: '' });
      load();
    } catch { /* handled */ } finally {
      setSaving(false);
    }
  };

  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'receptionist']}>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold flex items-center gap-2"><CalendarOff className="h-6 w-6 text-primary" /> إجازات الأطباء</h1>
            <p className="text-muted-foreground mt-1 text-sm">تسجيل الإجازات يمنع الحجز في فترتها تلقائياً</p>
          </div>
          {canManage && <Button onClick={() => setCreateOpen(true)}><PlusCircle className="h-4 w-4 ml-1" /> إجازة جديدة</Button>}
        </div>

        {loading ? (
          <Card><CardContent className="p-10 text-center"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto" /></CardContent></Card>
        ) : leaves.length === 0 ? (
          <Card><CardContent className="p-10 text-center text-muted-foreground">لا توجد إجازات مسجلة</CardContent></Card>
        ) : (
          <div className="space-y-3">
            {leaves.map((lv: any) => {
              const isActive = new Date(lv.endDate) >= new Date();
              return (
                <Card key={lv._id}>
                  <CardContent className="p-4 flex flex-wrap items-center gap-4">
                    <div className="flex-1 min-w-[200px]">
                      <p className="font-semibold">
                        {(lv.doctor as any)?.user?.name ? `د. ${(lv.doctor as any).user.name}` : 'طبيب'}
                      </p>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        من {new Date(lv.startDate).toLocaleDateString(DATE_LOCALE)} إلى {new Date(lv.endDate).toLocaleDateString(DATE_LOCALE)}
                        {lv.reason ? ` • ${lv.reason}` : ''}
                      </p>
                    </div>
                    <Badge variant="outline">{typeLabels[lv.type] || lv.type}</Badge>
                    <Badge variant={isActive ? 'default' : 'secondary'}>{isActive ? 'سارية' : 'منتهية'}</Badge>
                    {canManage && isActive && (
                      <Button size="sm" variant="ghost" className="text-destructive"
                        onClick={() => doctorAdminApi.cancelLeave(lv._id).then(() => { toast.success('تم إلغاء الإجازة'); load(); }).catch(() => {})}>
                        <Trash2 className="h-4 w-4 ml-1" /> إلغاء
                      </Button>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}

        <Modal isOpen={createOpen} onClose={() => setCreateOpen(false)} title="تسجيل إجازة طبيب">
          <div className="space-y-3">
            <Select
              label="الطبيب *"
              value={form.doctorId}
              onChange={(e: any) => setForm({ ...form, doctorId: e.target.value })}
              placeholder="اختر الطبيب"
              options={doctors.map((d: any) => ({ value: d._id, label: `د. ${(d.user as any)?.name}` }))}
            />
            <Select
              label="النوع"
              value={form.type}
              onChange={(e: any) => setForm({ ...form, type: e.target.value })}
              options={Object.entries(typeLabels).map(([value, label]) => ({ value, label }))}
            />
            <Input label="من تاريخ *" type="date" value={form.startDate} onChange={(e: any) => setForm({ ...form, startDate: e.target.value })} />
            <Input label="إلى تاريخ *" type="date" value={form.endDate} onChange={(e: any) => setForm({ ...form, endDate: e.target.value })} />
            <Input label="السبب (اختياري)" value={form.reason} onChange={(e: any) => setForm({ ...form, reason: e.target.value })} />
            <p className="text-xs text-muted-foreground">
              لن يتم حذف أي مواعيد قائمة — سيتم عرضها لك لمراجعتها وإعادة جدولتها.
            </p>
            <div className="flex gap-2 justify-end pt-2">
              <Button variant="outline" onClick={() => setCreateOpen(false)}>إلغاء</Button>
              <Button loading={saving} onClick={submitCreate}>حفظ</Button>
            </div>
          </div>
        </Modal>

        <Modal isOpen={!!lastAffected} onClose={() => setLastAffected(null)} title="مواعيد متأثرة بالإجازة">
          {!lastAffected || lastAffected.length === 0 ? (
            <p className="text-sm text-muted-foreground py-4 text-center">لا توجد مواعيد متأثرة</p>
          ) : (
            <div className="space-y-2 max-h-[60vh] overflow-y-auto">
              {lastAffected.map((a: any) => (
                <div key={a._id} className="p-3 border rounded-lg text-sm flex justify-between">
                  <span>{(a.patient as any)?.user?.name || a.patient}</span>
                  <span dir="ltr" className="text-muted-foreground">{new Date(a.date).toLocaleDateString(DATE_LOCALE)} • {a.startTime}</span>
                </div>
              ))}
            </div>
          )}
        </Modal>
      </div>
    </DashboardLayout>
  );
}
