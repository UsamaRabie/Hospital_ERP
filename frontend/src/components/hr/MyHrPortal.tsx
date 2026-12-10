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
import { hrApi, hrSelfApi } from '@/lib/api';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';
import { useAppSelector } from '@/hooks/redux';
import toast from 'react-hot-toast';
import { CalendarPlus, LogIn, LogOut, Wallet } from 'lucide-react';

interface MyAttendanceRow {
  _id: string;
  attendanceDate: string;
  attendanceStatus: string;
  checkInAt?: string | null;
  checkOutAt?: string | null;
  workedMinutes?: number;
  lateMinutes?: number;
}

interface MyLeaveRequestRow {
  _id: string;
  status: string;
  startDate: string;
  endDate: string;
  requestedDays: number;
  leaveType?: { name?: string };
  paid?: boolean;
}

const statusText: Record<string, string> = {
  pending: 'قيد الانتظار',
  approved: 'معتمدة',
  rejected: 'مرفوضة',
  cancelled: 'ملغاة',
};

export default function MyHrPortal() {
  const user = useAppSelector((s) => s.auth.user);
  const canRequestLeave = hasPermission(user?.permissions, PERMISSIONS.HR_LEAVE_REQUEST);
  const canViewAttendance = hasPermission(user?.permissions, PERMISSIONS.HR_ATTENDANCE_VIEW);

  const [todayRow, setTodayRow] = useState<MyAttendanceRow | null>(null);
  const [history, setHistory] = useState<MyAttendanceRow[]>([]);
  const [pageState, setPageState] = useState<PaginationState>({ page: 1, pages: 1, total: 0 });

  const [balances, setBalances] = useState<Array<{ _id: string; leaveType?: { name?: string }; allocatedDays: number; usedDays: number; carryOverDays: number; year: number }>>([]);
  const [requests, setRequests] = useState<MyLeaveRequestRow[]>([]);

  const [leaveTypes, setLeaveTypes] = useState<Array<{ _id: string; name: string; paid?: boolean }>>([]);
  const [requestOpen, setRequestOpen] = useState(false);
  const [requestForm, setRequestForm] = useState({ leaveTypeId: '', startDate: '', endDate: '', reason: '' });
  const [checking, setChecking] = useState(false);
  /* A staff account with no linked employee file answers 403 on every /hr/me
     route. Swallowing that left a blank portal, so the reason is shown. */
  const [selfServiceError, setSelfServiceError] = useState<string | null>(null);
  const serverMessage = (err: unknown) => {
    const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
    return typeof msg === 'string' && msg ? msg : 'تعذر تحميل بيانات الموظف';
  };

  const loadToday = useCallback(async () => {
    if (!canViewAttendance) return;
    try {
      const res = await hrSelfApi.myAttendance({ date: new Date().toISOString().slice(0, 10) });
      const items = ((res.data as { items?: MyAttendanceRow[] }).items) || [];
      setTodayRow(items[0] || null);
    } catch (err: unknown) {
      setSelfServiceError(serverMessage(err));
    }
  }, [canViewAttendance]);

  const loadHistory = useCallback(async () => {
    if (!canViewAttendance) return;
    try {
      const res = await hrSelfApi.myAttendance({ page: pageState.page, limit: 10 });
      const d = res.data as { items?: MyAttendanceRow[]; pagination?: PaginationState };
      setHistory(d.items || []);
      if (d.pagination) setPageState(d.pagination);
    } catch (err: unknown) {
      setSelfServiceError(serverMessage(err));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pageState.page, canViewAttendance]);

  const loadBalancesAndRequests = useCallback(async () => {
    if (!canRequestLeave) return;
    try {
      const [b, r, t] = await Promise.all([
        hrSelfApi.myBalances({ year: new Date().getFullYear() }),
        hrSelfApi.myLeaveRequests({ limit: 20 }),
        hrApi.leaveTypes(),
      ]);
      setBalances(((b.data as { items?: typeof balances }).items) || []);
      setRequests(((r.data as { items?: MyLeaveRequestRow[] }).items) || []);
      setLeaveTypes(((t.data as { leaveTypes?: Array<{ _id: string; name: string; paid?: boolean }> }).leaveTypes) || []);
    } catch (err: unknown) {
      setSelfServiceError(serverMessage(err));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canRequestLeave]);

  useEffect(() => {
    void loadToday();
  }, [loadToday]);
  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);
  useEffect(() => {
    void loadBalancesAndRequests();
  }, [loadBalancesAndRequests]);

  const punch = async (action: 'in' | 'out') => {
    setChecking(true);
    try {
      const res = action === 'in' ? await hrSelfApi.checkIn() : await hrSelfApi.checkOut();
      toast.success(action === 'in' ? 'تم تسجيل حضورك' : `تم تسجيل الانصراف - ${Math.round((res.data as { attendance?: { attendance?: { workedMinutes?: number } } }).attendance?.attendance?.workedMinutes ?? 0)} دقيقة عمل`);
      void loadToday();
      void loadHistory();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(msg || 'تعذر تسجيل البصمة');
    } finally {
      setChecking(false);
    }
  };

  const submitRequest = async () => {
    if (!requestForm.leaveTypeId || !requestForm.startDate || !requestForm.endDate) return toast.error('أكمل بيانات الطلب');
    try {
      await hrApi.submitLeaveRequest({
        leaveTypeId: requestForm.leaveTypeId,
        startDate: requestForm.startDate,
        endDate: requestForm.endDate,
        reason: requestForm.reason.trim() || 'طلب إجازة',
      });
      toast.success('تم تقديم الطلب - رصيدك محجوز لحين القرار');
      setRequestOpen(false);
      void loadBalancesAndRequests();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(msg || 'تعذر تقديم الطلب');
    }
  };

  return (
    <div className="space-y-4">
      {selfServiceError && (
        <Card className="border-destructive/40">
          <CardContent className="p-4 text-sm text-destructive">{selfServiceError}</CardContent>
        </Card>
      )}
      {/* check in / out card */}
      <Card>
        <CardHeader><CardTitle className="flex items-center gap-2 text-lg"><Wallet className="h-5 w-5 text-primary" /> بصمة اليوم</CardTitle></CardHeader>
        <CardContent className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-sm">
            {todayRow ? (
              <>
                <Badge variant={todayRow.attendanceStatus === 'present' ? 'default' : 'secondary'}>
                  {todayRow.attendanceStatus === 'present' ? 'حاضر' : todayRow.attendanceStatus === 'late' ? 'متأخر' : todayRow.attendanceStatus}
                </Badge>
                <span className="text-muted-foreground mr-2">
                  {todayRow.checkInAt ? `حضور ${new Date(todayRow.checkInAt).toLocaleTimeString(DATE_LOCALE, { hour: '2-digit', minute: '2-digit' })}` : 'بدون حضور'}
                  {todayRow.checkOutAt ? ` - انصراف ${new Date(todayRow.checkOutAt).toLocaleTimeString(DATE_LOCALE, { hour: '2-digit', minute: '2-digit' })}` : ''}
                </span>
              </>
            ) : (
              <span className="text-muted-foreground">لم يتم تسجيل بصمة اليوم بعد</span>
            )}
          </div>
          {canViewAttendance && (
            <div className="flex gap-2">
              <Button disabled={checking || !!todayRow?.checkInAt} onClick={() => void punch('in')}><LogIn className="h-4 w-4 ml-1" /> تسجيل حضور</Button>
              <Button variant="outline" disabled={checking || !todayRow?.checkInAt || !!todayRow?.checkOutAt} onClick={() => void punch('out')}><LogOut className="h-4 w-4 ml-1" /> تسجيل انصراف</Button>
            </div>
          )}
        </CardContent>
      </Card>

      {/* balances + requests */}
      {canRequestLeave && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">أرصدتي هذا العام</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {balances.length === 0 ? (
                <p className="text-xs text-muted-foreground">لا توجد أرصدة</p>
              ) : (
                balances.map((b) => (
                  <div key={b._id} className="rounded-lg border p-2.5 flex items-center justify-between text-sm">
                    <span>{b.leaveType?.name}</span>
                    <span className="text-xs text-muted-foreground">
                      متبقٍ <strong>{Math.max(0, b.allocatedDays + b.carryOverDays - b.usedDays)}</strong> / {b.allocatedDays}
                    </span>
                  </div>
                ))
              )}
              <Button size="sm" className="w-full" onClick={() => setRequestOpen(true)}>
                <CalendarPlus className="h-4 w-4 ml-1" /> طلب إجازة
              </Button>
            </CardContent>
          </Card>

          <Card className="lg:col-span-2">
            <CardHeader><CardTitle className="text-base">طلباتي السابقة</CardTitle></CardHeader>
            <CardContent>
              {requests.length === 0 ? (
                <p className="text-xs text-muted-foreground py-4 text-center">لا توجد طلبات</p>
              ) : (
                <div className="space-y-2">
                  {requests.map((r) => (
                    <div key={r._id} className="rounded-lg border p-2.5 flex items-center justify-between text-sm">
                      <div>
                        <span>{r.leaveType?.name}</span>
                        <span className="text-xs text-muted-foreground block">
                          {new Date(r.startDate).toLocaleDateString(DATE_LOCALE)} - {new Date(r.endDate).toLocaleDateString(DATE_LOCALE)} ({r.requestedDays} أيام)
                        </span>
                      </div>
                      <Badge variant={r.status === 'approved' ? 'default' : r.status === 'pending' ? 'secondary' : r.status === 'rejected' ? 'destructive' : 'outline'}>
                        {statusText[r.status] || r.status}
                      </Badge>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* history */}
      {canViewAttendance && (
        <Card>
          <CardHeader><CardTitle className="text-base">سجل حضوري</CardTitle></CardHeader>
          <CardContent>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-right text-muted-foreground border-b">
                    <th className="py-2 px-3">التاريخ</th>
                    <th className="py-2 px-3">الحالة</th>
                    <th className="py-2 px-3">حضور</th>
                    <th className="py-2 px-3">انصراف</th>
                    <th className="py-2 px-3">دقائق العمل</th>
                  </tr>
                </thead>
                <tbody>
                  {history.length === 0 ? (
                    <tr><td colSpan={5} className="py-6 text-center text-muted-foreground">لا توجد سجلات</td></tr>
                  ) : (
                    history.map((row) => (
                      <tr key={row._id} className="border-b last:border-0 hover:bg-muted/40">
                        <td className="py-2 px-3">{new Date(row.attendanceDate).toLocaleDateString(DATE_LOCALE)}</td>
                        <td className="py-2 px-3">{row.attendanceStatus === 'present' ? 'حاضر' : row.attendanceStatus === 'late' ? 'متأخر' : row.attendanceStatus === 'absent' ? 'غائب' : row.attendanceStatus}</td>
                        <td className="py-2 px-3 text-xs">{row.checkInAt ? new Date(row.checkInAt).toLocaleTimeString(DATE_LOCALE, { hour: '2-digit', minute: '2-digit' }) : '-'}</td>
                        <td className="py-2 px-3 text-xs">{row.checkOutAt ? new Date(row.checkOutAt).toLocaleTimeString(DATE_LOCALE, { hour: '2-digit', minute: '2-digit' }) : '-'}</td>
                        <td className="py-2 px-3">{typeof row.workedMinutes === 'number' ? Math.round(row.workedMinutes) : '-'}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            <Pagination {...pageState} onChange={(page) => setPageState((p) => ({ ...p, page }))} />
          </CardContent>
        </Card>
      )}

      <Modal isOpen={requestOpen} onClose={() => setRequestOpen(false)} title="طلب إجازة جديد" size="sm">
        <div className="space-y-3">
          <Select
            label="نوع الإجازة *"
            value={requestForm.leaveTypeId}
            onChange={(e) => setRequestForm({ ...requestForm, leaveTypeId: e.target.value })}
            options={[{ value: '', label: '— اختر —' }, ...leaveTypes.map((t) => ({ value: t._id, label: `${t.name}${t.paid === false ? ' (بدون راتب)' : ''}` }))]}
          />
          <Input label="من *" type="date" value={requestForm.startDate} onChange={(e) => setRequestForm({ ...requestForm, startDate: e.target.value })} />
          <Input label="إلى *" type="date" value={requestForm.endDate} onChange={(e) => setRequestForm({ ...requestForm, endDate: e.target.value })} />
          <Input label="السبب" value={requestForm.reason} onChange={(e) => setRequestForm({ ...requestForm, reason: e.target.value })} />
        </div>
        <div className="flex justify-end gap-2 mt-4">
          <Button variant="outline" onClick={() => setRequestOpen(false)}>إلغاء</Button>
          <Button onClick={() => void submitRequest()}>تقديم</Button>
        </div>
      </Modal>
    </div>
  );
}
