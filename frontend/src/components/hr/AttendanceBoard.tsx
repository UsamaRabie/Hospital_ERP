'use client';
import { DATE_LOCALE } from '@/lib/format';

import { useCallback, useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Modal } from '@/components/ui/modal';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import Pagination, { PaginationState } from '@/components/shared/Pagination';
import { hrApi } from '@/lib/api';
import { hasAnyPermission, hasPermission, PERMISSIONS } from '@/lib/permissions';
import { useAppSelector } from '@/hooks/redux';
import toast from 'react-hot-toast';
import { CalendarCheck2, ClipboardCheck, LogIn, LogOut } from 'lucide-react';

interface AttendanceRow {
  _id: string;
  attendanceDate: string;
  attendanceStatus: string;
  checkInAt?: string | null;
  checkOutAt?: string | null;
  workedMinutes?: number;
  lateMinutes?: number;
  source?: string;
  employee?: { name?: string; employeeCode?: string };
}

interface CorrectionRow {
  _id: string;
  status: string;
  proposedCheckInAt?: string;
  proposedCheckOutAt?: string;
  reason?: string;
  reviewNotes?: string;
  requestedBy?: { name?: string };
}

const statusLabels: Record<string, { label: string; variant: 'default' | 'secondary' | 'destructive' | 'outline' }> = {
  present: { label: 'حاضر', variant: 'default' },
  late: { label: 'متأخر', variant: 'secondary' },
  absent: { label: 'غائب', variant: 'destructive' },
  half_day: { label: 'نصف يوم', variant: 'secondary' },
  incomplete: { label: 'غير مكتمل', variant: 'outline' },
  off_day: { label: 'راحة', variant: 'outline' },
  holiday: { label: 'عطلة', variant: 'outline' },
  leave: { label: 'إجازة', variant: 'outline' },
};

const today = () => new Date().toISOString().slice(0, 10);

export default function AttendanceBoard() {
  const user = useAppSelector((s) => s.auth.user);
  const canCreate = hasPermission(user?.permissions, PERMISSIONS.HR_ATTENDANCE_CREATE);
  const canCorrect = hasPermission(user?.permissions, PERMISSIONS.HR_ATTENDANCE_CORRECT);
  const canApproveCorrections = hasPermission(user?.permissions, PERMISSIONS.HR_ATTENDANCE_APPROVE);

  const [rows, setRows] = useState<AttendanceRow[]>([]);
  const [pageState, setPageState] = useState<PaginationState>({ page: 1, pages: 1, total: 0 });
  const [dateFilter, setDateFilter] = useState(today());
  const [loading, setLoading] = useState(true);

  const [manualOpen, setManualOpen] = useState(false);
  const [employees, setEmployees] = useState<Array<{ _id: string; name: string; employeeCode?: string }>>([]);
  const [manualForm, setManualForm] = useState({ employeeId: '', date: today(), checkInAt: '', checkOutAt: '', status: 'present' });

  const [corrections, setCorrections] = useState<CorrectionRow[]>([]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await hrApi.attendance({ date: dateFilter || undefined, page: pageState.page, limit: 15 });
      const d = res.data as { items?: AttendanceRow[]; pagination?: PaginationState };
      setRows(d.items || []);
      if (d.pagination) setPageState(d.pagination);
    } catch {
      toast.error('تعذر تحميل الحضور');
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dateFilter, pageState.page]);

  const loadCorrections = useCallback(async () => {
    if (!canApproveCorrections) return;
    try {
      const res = await hrApi.corrections({ status: 'pending', limit: 20 });
      setCorrections(((res.data as { items?: CorrectionRow[] }).items) || []);
    } catch {
      /* corrections are optional surface */
    }
  }, [canApproveCorrections]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    void loadCorrections();
    hrApi.employees({ limit: 200 })
      .then((r) => setEmployees(((r.data as { employees?: Array<{ _id: string; name: string; employeeCode?: string }> }).employees) || []))
      .catch(() => undefined);
  }, [loadCorrections]);

  const submitManual = async () => {
    if (!manualForm.employeeId || !manualForm.date) return toast.error('اختر الموظف والتاريخ');
    try {
      await hrApi.createAttendance({
        employeeId: manualForm.employeeId,
        date: manualForm.date,
        checkInAt: manualForm.checkInAt || undefined,
        checkOutAt: manualForm.checkOutAt || undefined,
        status: manualForm.status,
      });
      toast.success('تم تسجيل الحضور يدوياً');
      setManualOpen(false);
      void load();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(msg || 'فشل التسجيل اليدوي');
    }
  };

  const decideCorrection = async (id: string, decision: 'approve' | 'reject') => {
    try {
      await hrApi.decideCorrection(id, decision);
      toast.success(decision === 'approve' ? 'تم اعتماد التصحيح وإعادة احتساب اليوم' : 'تم رفض التصحيح');
      void loadCorrections();
      void load();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(msg || 'تعذر تنفيذ القرار');
    }
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <CardTitle className="flex items-center gap-2 text-lg"><CalendarCheck2 className="h-5 w-5 text-primary" /> سجل الحضور والانصراف</CardTitle>
          {canCreate && (
            <Button size="sm" onClick={() => setManualOpen(true)}><ClipboardCheck className="h-4 w-4 ml-1" /> تسجيل يدوي</Button>
          )}
        </CardHeader>
        <CardContent>
          <div className="flex flex-col sm:flex-row gap-3 mb-4">
            <Input label="التاريخ" type="date" value={dateFilter} onChange={(e) => { setDateFilter(e.target.value); setPageState((p) => ({ ...p, page: 1 })); }} className="sm:w-56" />
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-right text-muted-foreground border-b">
                  <th className="py-2 px-3">الموظف</th>
                  <th className="py-2 px-3">الحالة</th>
                  <th className="py-2 px-3">حضور</th>
                  <th className="py-2 px-3">انصراف</th>
                  <th className="py-2 px-3">دقائق العمل</th>
                  <th className="py-2 px-3">تأخير (د)</th>
                  <th className="py-2 px-3">المصدر</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={7} className="py-8 text-center text-muted-foreground">جارٍ التحميل...</td></tr>
                ) : rows.length === 0 ? (
                  <tr><td colSpan={7} className="py-8 text-center text-muted-foreground">لا توجد سجلات في هذا اليوم</td></tr>
                ) : (
                  rows.map((row) => {
                    const st = statusLabels[row.attendanceStatus] || { label: row.attendanceStatus, variant: 'outline' as const };
                    return (
                      <tr key={row._id} className="border-b last:border-0 hover:bg-muted/40">
                        <td className="py-2 px-3">{row.employee?.name}<span className="block text-xs text-muted-foreground font-mono">{row.employee?.employeeCode}</span></td>
                        <td className="py-2 px-3"><Badge variant={st.variant}>{st.label}</Badge></td>
                        <td className="py-2 px-3 text-xs">{row.checkInAt ? new Date(row.checkInAt).toLocaleTimeString(DATE_LOCALE, { hour: '2-digit', minute: '2-digit' }) : '-'}</td>
                        <td className="py-2 px-3 text-xs">{row.checkOutAt ? new Date(row.checkOutAt).toLocaleTimeString(DATE_LOCALE, { hour: '2-digit', minute: '2-digit' }) : '-'}</td>
                        <td className="py-2 px-3">{typeof row.workedMinutes === 'number' ? Math.round(row.workedMinutes) : '-'}</td>
                        <td className="py-2 px-3">{row.lateMinutes || 0}</td>
                        <td className="py-2 px-3 text-xs text-muted-foreground">{row.source === 'self_service' ? 'ذاتي' : row.source === 'system' ? 'نظام' : row.source === 'manual' ? 'يدوي' : row.source}</td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
          <Pagination {...pageState} onChange={(page) => setPageState((p) => ({ ...p, page }))} />
        </CardContent>
      </Card>

      {canApproveCorrections && (
        <Card>
          <CardHeader><CardTitle className="text-lg">طلبات تصحيح الحضور المعلقة</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            {corrections.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-4">لا توجد طلبات معلقة</p>
            ) : (
              corrections.map((c) => (
                <div key={c._id} className="rounded-lg border p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="text-sm">
                    <span className="font-medium">{c.requestedBy?.name || 'موظف'}</span>
                    <span className="text-xs text-muted-foreground block mt-0.5">
                      سبب: {c.reason || '-'}
                      {c.proposedCheckInAt ? ` - حضور مقترح: ${new Date(c.proposedCheckInAt).toLocaleString(DATE_LOCALE)}` : ''}
                      {c.proposedCheckOutAt ? ` - انصراف مقترح: ${new Date(c.proposedCheckOutAt).toLocaleString(DATE_LOCALE)}` : ''}
                    </span>
                  </div>
                  <div className="flex gap-2">
                    <Button size="sm" onClick={() => void decideCorrection(c._id, 'approve')}>اعتماد</Button>
                    <Button size="sm" variant="destructive" onClick={() => void decideCorrection(c._id, 'reject')}>رفض</Button>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      )}

      {!canCreate && !canCorrect && !hasAnyPermission(user?.permissions, [PERMISSIONS.HR_ATTENDANCE_VIEW]) && null}

      <Modal isOpen={manualOpen} onClose={() => setManualOpen(false)} title="تسجيل حضور يدوي">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Select
            label="الموظف *"
            value={manualForm.employeeId}
            onChange={(e) => setManualForm({ ...manualForm, employeeId: e.target.value })}
            options={[{ value: '', label: '— اختر —' }, ...employees.map((emp) => ({ value: emp._id, label: `${emp.name}${emp.employeeCode ? ` (${emp.employeeCode})` : ''}` }))]}
          />
          <Input label="التاريخ *" type="date" value={manualForm.date} onChange={(e) => setManualForm({ ...manualForm, date: e.target.value })} />
          <Input label="وقت الحضور" type="time" value={manualForm.checkInAt} onChange={(e) => setManualForm({ ...manualForm, checkInAt: e.target.value })} />
          <Input label="وقت الانصراف" type="time" value={manualForm.checkOutAt} onChange={(e) => setManualForm({ ...manualForm, checkOutAt: e.target.value })} />
          <Select
            label="الحالة"
            value={manualForm.status}
            onChange={(e) => setManualForm({ ...manualForm, status: e.target.value })}
            options={[
              { value: 'present', label: 'حاضر' },
              { value: 'late', label: 'متأخر' },
              { value: 'absent', label: 'غائب' },
              { value: 'half_day', label: 'نصف يوم' },
            ]}
          />
        </div>
        <div className="flex justify-end gap-2 mt-4">
          <Button variant="outline" onClick={() => setManualOpen(false)}>إلغاء</Button>
          <Button onClick={() => void submitManual()}><LogIn className="h-4 w-4 ml-1" /><LogOut className="hidden" /> حفظ</Button>
        </div>
      </Modal>
    </div>
  );
}
