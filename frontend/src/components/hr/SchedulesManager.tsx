'use client';
import RowActions from '@/components/shared/RowActions';
import { DATE_LOCALE } from '@/lib/format';

import { useCallback, useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Modal } from '@/components/ui/modal';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import Pagination, { PaginationState } from '@/components/shared/Pagination';
import { hrApi, hospitalApi } from '@/lib/api';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';
import { useAppSelector } from '@/hooks/redux';
import toast from 'react-hot-toast';
import { CalendarClock, CalendarOff, Clock, PlusCircle, Trash2 } from 'lucide-react';

interface ScheduleRow {
  _id: string;
  employee?: { name?: string; employeeCode?: string };
  branch?: { name?: string };
  shift?: { name?: string; startTime?: string; endTime?: string };
  daysOfWeek: number[];
  effectiveFrom: string;
  effectiveTo?: string | null;
}

interface ShiftRow {
  _id: string;
  code: string;
  name: string;
  startTime: string;
  endTime: string;
  crossesMidnight?: boolean;
}

const dayLabels = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

export default function SchedulesManager() {
  const user = useAppSelector((s) => s.auth.user);
  const canManage = hasPermission(user?.permissions, PERMISSIONS.HR_SCHEDULES_MANAGE);

  const [rows, setRows] = useState<ScheduleRow[]>([]);
  const [pageState, setPageState] = useState<PaginationState>({ page: 1, pages: 1, total: 0 });
  const [shifts, setShifts] = useState<ShiftRow[]>([]);
  const [holidays, setHolidays] = useState<Array<{ _id: string; name: string; date: string; scope: string }>>([]);
  const [loading, setLoading] = useState(true);

  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [shiftOpen, setShiftOpen] = useState(false);
  const [holidayOpen, setHolidayOpen] = useState(false);
  const [employees, setEmployees] = useState<Array<{ _id: string; name: string; employeeCode?: string }>>([]);
  const [branches, setBranches] = useState<Array<{ _id: string; name: string }>>([]);

  const [scheduleForm, setScheduleForm] = useState({ employee: '', branch: '', shift: '', effectiveFrom: '', effectiveTo: '', days: [] as number[] });
  const [shiftForm, setShiftForm] = useState({ code: '', name: '', startTime: '08:00', endTime: '16:00' });
  const [holidayForm, setHolidayForm] = useState({ name: '', date: '', scope: 'global', branchId: '' });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [s, sh, h] = await Promise.all([
        hrApi.schedules({ page: pageState.page, limit: 10 }),
        hrApi.shifts(),
        hrApi.holidays(),
      ]);
      setRows(((s.data as { items?: ScheduleRow[] }).items) || []);
      if ((s.data as { pagination?: PaginationState }).pagination) setPageState((s.data as { pagination: PaginationState }).pagination);
      const shiftPayload = (sh.data as { shifts?: ShiftRow[] | { items?: ShiftRow[] } }).shifts;
      setShifts(Array.isArray(shiftPayload) ? shiftPayload : shiftPayload?.items || []);
      const holidayPayload = (h.data as { holidays?: unknown }).holidays;
      const holidayRows = Array.isArray(holidayPayload)
        ? (holidayPayload as Array<{ _id: string; name: string; date: string; scope: string }>)
        : ((holidayPayload as { items?: Array<{ _id: string; name: string; date: string; scope: string }> } | undefined)?.items || []);
      setHolidays(holidayRows);
    } catch {
      toast.error('تعذر تحميل الجداول');
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pageState.page]);

  useEffect(() => {
    void load();
    hrApi.employees({ limit: 200 })
      .then((r) => setEmployees(((r.data as { employees?: Array<{ _id: string; name: string; employeeCode?: string }> }).employees) || []))
      .catch(() => undefined);
    hospitalApi.getBranches()
      .then((r) => setBranches(((r.data as { branches?: Array<{ _id: string; name: string }> }).branches) || []))
      .catch(() => undefined);
  }, []);

  const toggleDay = (day: number) => {
    setScheduleForm((f) => ({
      ...f,
      days: f.days.includes(day) ? f.days.filter((d) => d !== day) : [...f.days, day].sort((a, b) => a - b),
    }));
  };

  const submitSchedule = async () => {
    if (!scheduleForm.employee || !scheduleForm.branch || !scheduleForm.shift || !scheduleForm.effectiveFrom || scheduleForm.days.length === 0) {
      return toast.error('أكمل جميع الحقول واختر أيام الأسبوع');
    }
    try {
      await hrApi.createSchedule({
        employee: scheduleForm.employee,
        branch: scheduleForm.branch,
        shift: scheduleForm.shift,
        daysOfWeek: scheduleForm.days,
        effectiveFrom: scheduleForm.effectiveFrom,
        effectiveTo: scheduleForm.effectiveTo || undefined,
      });
      toast.success('تم إنشاء الجدول');
      setScheduleOpen(false);
      void load();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(msg || 'فشل إنشاء الجدول');
    }
  };

  const submitShift = async () => {
    if (!shiftForm.code.trim() || !shiftForm.name.trim()) return toast.error('رمز واسم الوردية مطلوبان');
    try {
      await hrApi.createShift(shiftForm);
      toast.success('تمت إضافة الوردية');
      setShiftOpen(false);
      void load();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(msg || 'فشل إنشاء الوردية');
    }
  };

  const submitHoliday = async () => {
    if (!holidayForm.name.trim() || !holidayForm.date) return toast.error('اسم العطلة والتاريخ مطلوبان');
    try {
      await hrApi.createHoliday({
        name: holidayForm.name.trim(),
        date: holidayForm.date,
        scope: holidayForm.scope,
        branch: holidayForm.scope === 'branch' ? holidayForm.branchId : undefined,
      });
      toast.success('تمت إضافة العطلة');
      setHolidayOpen(false);
      void load();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(msg || 'فشل إنشاء العطلة');
    }
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <CardTitle className="flex items-center gap-2 text-lg"><CalendarClock className="h-5 w-5 text-primary" /> جداول العمل الأسبوعية</CardTitle>
          <div className="flex gap-2">
            {canManage && (
              <>
                <Button size="sm" variant="outline" onClick={() => setShiftOpen(true)}><Clock className="h-4 w-4 ml-1" /> وردية جديدة</Button>
                <Button size="sm" variant="outline" onClick={() => setHolidayOpen(true)}><CalendarOff className="h-4 w-4 ml-1" /> عطلة رسمية</Button>
                <Button size="sm" onClick={() => setScheduleOpen(true)}><PlusCircle className="h-4 w-4 ml-1" /> جدول جديد</Button>
              </>
            )}
          </div>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-right text-muted-foreground border-b">
                  <th className="py-2 px-3">الموظف</th>
                  <th className="py-2 px-3">الفرع</th>
                  <th className="py-2 px-3">الوردية</th>
                  <th className="py-2 px-3">الأيام</th>
                  <th className="py-2 px-3">ساري من</th>
                  <th className="py-2 px-3"></th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={6} className="py-8 text-center text-muted-foreground">جارٍ التحميل...</td></tr>
                ) : rows.length === 0 ? (
                  <tr><td colSpan={6} className="py-8 text-center text-muted-foreground">لا توجد جداول</td></tr>
                ) : (
                  rows.map((row) => (
                    <tr key={row._id} className="border-b last:border-0 hover:bg-muted/40">
                      <td className="py-2 px-3">{row.employee?.name}<span className="block text-xs text-muted-foreground font-mono">{row.employee?.employeeCode}</span></td>
                      <td className="py-2 px-3">{row.branch?.name || '-'}</td>
                      <td className="py-2 px-3">{row.shift?.name}{row.shift ? <span className="block text-xs text-muted-foreground">{row.shift.startTime} - {row.shift.endTime}</span> : null}</td>
                      <td className="py-2 px-3">
                        <div className="flex flex-wrap gap-1">
                          {(row.daysOfWeek || []).map((d) => (
                            <Badge key={d} variant="secondary" className="text-[10px]">{dayLabels[d % 7]}</Badge>
                          ))}
                        </div>
                      </td>
                      <td className="py-2 px-3 text-xs">{new Date(row.effectiveFrom).toLocaleDateString(DATE_LOCALE)}{row.effectiveTo ? ` - ${new Date(row.effectiveTo).toLocaleDateString(DATE_LOCALE)}` : ''}</td>
                      <td className="py-2 px-3"><RowActions>
                        {canManage && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={async () => {
                              try {
                                await hrApi.deleteSchedule(row._id);
                                toast.success('تم حذف الجدول');
                                void load();
                              } catch {
                                toast.error('تعذر الحذف');
                              }
                            }}
                          >
                            <Trash2 className="h-4 w-4 text-destructive" />
                          </Button>
                        )}
                      </RowActions></td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <Pagination {...pageState} onChange={(page) => setPageState((p) => ({ ...p, page }))} />

          {/* holidays strip */}
          <div className="mt-5">
            <p className="text-sm font-medium mb-2 flex items-center gap-1.5"><CalendarOff className="h-4 w-4" /> العطلات الرسمية</p>
            <div className="flex flex-wrap gap-2">
              {holidays.length === 0 ? (
                <span className="text-xs text-muted-foreground">لا توجد عطلات مسجلة</span>
              ) : (
                holidays.map((h) => (
                  <Badge key={h._id} variant="outline" className="gap-1">
                    {h.name} - {new Date(h.date).toLocaleDateString(DATE_LOCALE)} ({h.scope === 'global' ? 'عام' : 'فرع'})
                  </Badge>
                ))
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      <Modal isOpen={scheduleOpen} onClose={() => setScheduleOpen(false)} title="جدول عمل جديد">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Select
            label="الموظف *"
            value={scheduleForm.employee}
            onChange={(e) => setScheduleForm({ ...scheduleForm, employee: e.target.value })}
            options={[{ value: '', label: '— اختر —' }, ...employees.map((emp) => ({ value: emp._id, label: `${emp.name}${emp.employeeCode ? ` (${emp.employeeCode})` : ''}` }))]}
          />
          <Select
            label="الفرع *"
            value={scheduleForm.branch}
            onChange={(e) => setScheduleForm({ ...scheduleForm, branch: e.target.value })}
            options={[{ value: '', label: '— اختر —' }, ...branches.map((b) => ({ value: b._id, label: b.name }))]}
          />
          <Select
            label="الوردية *"
            value={scheduleForm.shift}
            onChange={(e) => setScheduleForm({ ...scheduleForm, shift: e.target.value })}
            options={[{ value: '', label: '— اختر —' }, ...shifts.map((sh) => ({ value: sh._id, label: `${sh.name} (${sh.startTime}-${sh.endTime})` }))]}
          />
          <Input label="ساري من *" type="date" value={scheduleForm.effectiveFrom} onChange={(e) => setScheduleForm({ ...scheduleForm, effectiveFrom: e.target.value })} />
          <Input label="حتى (اختياري)" type="date" value={scheduleForm.effectiveTo} onChange={(e) => setScheduleForm({ ...scheduleForm, effectiveTo: e.target.value })} />
        </div>
        <div className="mt-3">
          <p className="text-sm font-medium mb-1.5">أيام العمل *</p>
          <div className="flex flex-wrap gap-1.5">
            {dayLabels.map((label, day) => (
              <button
                key={day}
                type="button"
                onClick={() => toggleDay(day)}
                className={`px-2.5 py-1 rounded-full text-xs border transition-colors ${scheduleForm.days.includes(day) ? 'bg-primary text-primary-foreground border-primary' : 'border-input hover:bg-muted'}`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="flex justify-end gap-2 mt-4">
          <Button variant="outline" onClick={() => setScheduleOpen(false)}>إلغاء</Button>
          <Button onClick={() => void submitSchedule()}>حفظ</Button>
        </div>
      </Modal>

      <Modal isOpen={shiftOpen} onClose={() => setShiftOpen(false)} title="وردية جديدة" size="sm">
        <div className="space-y-3">
          <Input label="الرمز *" value={shiftForm.code} onChange={(e) => setShiftForm({ ...shiftForm, code: e.target.value.toUpperCase() })} />
          <Input label="الاسم *" value={shiftForm.name} onChange={(e) => setShiftForm({ ...shiftForm, name: e.target.value })} />
          <div className="grid grid-cols-2 gap-2">
            <Input label="البداية *" type="time" value={shiftForm.startTime} onChange={(e) => setShiftForm({ ...shiftForm, startTime: e.target.value })} />
            <Input label="النهاية *" type="time" value={shiftForm.endTime} onChange={(e) => setShiftForm({ ...shiftForm, endTime: e.target.value })} />
          </div>
        </div>
        <div className="flex justify-end gap-2 mt-4">
          <Button variant="outline" onClick={() => setShiftOpen(false)}>إلغاء</Button>
          <Button onClick={() => void submitShift()}>حفظ</Button>
        </div>
      </Modal>

      <Modal isOpen={holidayOpen} onClose={() => setHolidayOpen(false)} title="عطلة رسمية" size="sm">
        <div className="space-y-3">
          <Input label="الاسم *" value={holidayForm.name} onChange={(e) => setHolidayForm({ ...holidayForm, name: e.target.value })} />
          <Input label="التاريخ *" type="date" value={holidayForm.date} onChange={(e) => setHolidayForm({ ...holidayForm, date: e.target.value })} />
          <Select
            label="النطاق"
            value={holidayForm.scope}
            onChange={(e) => setHolidayForm({ ...holidayForm, scope: e.target.value })}
            options={[
              { value: 'global', label: 'عام (كل الفروع)' },
              { value: 'branch', label: 'فرع محدد' },
            ]}
          />
          {holidayForm.scope === 'branch' && (
            <Select
              label="الفرع"
              value={holidayForm.branchId}
              onChange={(e) => setHolidayForm({ ...holidayForm, branchId: e.target.value })}
              options={[{ value: '', label: '— اختر —' }, ...branches.map((b) => ({ value: b._id, label: b.name }))]}
            />
          )}
        </div>
        <div className="flex justify-end gap-2 mt-4">
          <Button variant="outline" onClick={() => setHolidayOpen(false)}>إلغاء</Button>
          <Button onClick={() => void submitHoliday()}>حفظ</Button>
        </div>
      </Modal>
    </div>
  );
}
