'use client';
import { DATE_LOCALE } from '@/lib/format';

import { Suspense, useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { DashboardLayout } from '@/components/shared/DashboardLayout';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Select } from '@/components/ui/select';
import { appointmentApi, visitApi, invoicesApi } from '@/lib/api';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';
import { useAppSelector } from '@/hooks/redux';
import type { IAppointment } from '@/types';
import toast from 'react-hot-toast';
import { CheckCircle2, XCircle, DoorOpen, UserX, CalendarX2, Banknote, FileText } from 'lucide-react';

const statusMeta: Record<string, { label: string; className: string }> = {
  pending: { label: 'بانتظار الاعتماد', className: 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300' },
  confirmed: { label: 'مؤكد', className: 'bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300' },
  checked_in: { label: 'حاضر', className: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900/30 dark:text-indigo-300' },
  in_consultation: { label: 'قيد الكشف', className: 'bg-purple-100 text-purple-800 dark:bg-purple-900/30 dark:text-purple-300' },
  completed: { label: 'مكتمل', className: 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300' },
  cancelled: { label: 'ملغي', className: 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300' },
  rejected: { label: 'مرفوض', className: 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300' },
  rescheduled: { label: 'معاد جدولته', className: 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300' },
  no_show: { label: 'لم يحضر', className: 'bg-orange-100 text-orange-800 dark:bg-orange-900/30 dark:text-orange-300' },
};

export default function ReceptionAppointmentsPage() {
  return (
    <Suspense>
      <ReceptionAppointmentsInner />
    </Suspense>
  );
}

function ReceptionAppointmentsInner() {
  const searchParams = useSearchParams();
  const user = useAppSelector((s) => s.auth.user);
  const [appointments, setAppointments] = useState<IAppointment[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState(searchParams.get('status') || '');
  const [dateFilter, setDateFilter] = useState('');

  const load = useCallback(() => {
    setLoading(true);
    const params: Record<string, string | number> = {};
    if (statusFilter) params.status = statusFilter;
    if (dateFilter) params.date = dateFilter;
    appointmentApi.getAll(params)
      .then((res) => setAppointments(res.data.appointments || res.data.data || []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [statusFilter, dateFilter]);

  useEffect(() => { load(); }, [load]);

  /* Money actions are hidden from roles that cannot perform them (nursing
     checks patients in and out but never collects). */
  const canRecordPayment = hasPermission(user?.permissions, PERMISSIONS.PAYMENTS_RECORD);
  const canCreateInvoice = hasPermission(user?.permissions, PERMISSIONS.INVOICES_CREATE);

  const transition = async (id: string, status: string, extra?: any) => {
    try {
      await appointmentApi.updateStatus(id, { status, ...extra });
      toast.success('تم تحديث حالة الموعد');
      load();
    } catch { /* handled */ }
  };

  /* Collection goes through the canonical invoice domain:
     locate the appointment's invoice, settle its remaining balance.
     The idempotency key makes a double-click harmless. */
  const collectPayment = async (appointmentId: string) => {
    try {
      const found = await invoicesApi.list({ appointmentId, page: 1, limit: 5 });
      const inv = (found.data?.invoices || []).find((i: any) => i.status !== 'cancelled');
      if (!inv) {
        toast.error('لا توجد فاتورة مرتبطة بهذا الموعد');
        return;
      }
      if (inv.balance <= 0) {
        toast.success('الفاتورة مسددة بالكامل');
        load();
        return;
      }
      await invoicesApi.pay(inv._id, {
        amount: inv.balance,
        method: 'cash',
        idempotencyKey: `reception-${appointmentId}-${inv._id}`,
      });
      toast.success('تم تسجيل التحصيل وإصدار الإيصال');
      load();
    } catch { /* handled */ }
  };

  /* Phase 5 — invoice from the completed clinical encounter.
     Idempotent: if a bill already exists the server returns it untouched. */
  const generateVisitInvoice = async (appointmentId: string) => {
    try {
      const ctx = await visitApi.getByAppointment(appointmentId);
      const v = ctx.data?.visit;
      if (!v) {
        toast.error('لا توجد زيارة موثقة لهذا الموعد');
        return;
      }
      if (v.status !== 'completed') {
        toast.error('الزيارة لم تُكمل طبياً بعد');
        return;
      }
      if (ctx.data?.invoice) {
        toast.success(`الفاتورة ${ctx.data.invoice.invoiceNumber} موجودة مسبقاً — الرصيد ${ctx.data.invoice.balance ?? 0}`);
        return;
      }
      const res = await visitApi.generateInvoice(v._id);
      const warnings: string[] = res.data?.warnings || [];
      if (warnings.length) toast(warnings[0], { icon: '⚠️' });
      else toast.success(`تم إنشاء الفاتورة ${res.data?.invoice?.invoiceNumber}`);
    } catch { /* handled */ }
  };

  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'receptionist', 'nurse']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold">جميع المواعيد</h1>
          <p className="text-muted-foreground mt-1 text-sm">إدارة واعتماد حجوزات المستشفى</p>
        </div>

        <div className="flex flex-wrap gap-3">
          <div className="w-48">
            <Select
              value={statusFilter}
              onChange={(e: any) => setStatusFilter(e.target.value)}
              options={[
                { value: '', label: 'كل الحالات' },
                ...Object.entries(statusMeta).map(([value, m]) => ({ value, label: m.label })),
              ]}
            />
          </div>
          <input
            type="date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            className="h-10 rounded-lg border border-input bg-background px-3 text-sm"
          />
        </div>

        {loading ? (
          <Card><CardContent className="p-10 text-center"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto" /></CardContent></Card>
        ) : appointments.length === 0 ? (
          <Card><CardContent className="p-10 text-center text-muted-foreground">لا توجد مواعيد مطابقة</CardContent></Card>
        ) : (
          <div className="space-y-3">
            {appointments.map((apt: any) => {
              const doctorName = apt.doctor?.user?.name || '';
              const patientName = apt.patient?.user?.name || '';
              const meta = statusMeta[apt.status] || { label: apt.status, className: '' };
              return (
                <Card key={apt._id}>
                  <CardContent className="p-4 flex flex-wrap items-center gap-4">
                    <div className="flex-1 min-w-[200px]">
                      <p className="font-semibold">
                        {patientName}
                        {apt.familyMemberName ? ` (${apt.familyMemberName})` : ''}
                      </p>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {doctorName} • {new Date(apt.date).toLocaleDateString(DATE_LOCALE)} • {apt.startTime}-{apt.endTime}
                        {apt.source ? ` • ${apt.source === 'online' ? 'أونلاين' : apt.source === 'reception' ? 'استقبال' : apt.source}` : ''}
                      </p>
                      {apt.reason && <p className="text-xs text-muted-foreground mt-1 line-clamp-1">{apt.reason}</p>}
                    </div>
                    <span className={`px-2.5 py-1 rounded-full text-xs font-medium ${meta.className}`}>{meta.label}</span>
                    {apt.isPaid && (
                      <span className="px-2.5 py-1 rounded-full text-xs font-medium bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300">
                        مدفوع{apt.paymentMethod === 'cash' ? ' • نقداً' : ''}
                      </span>
                    )}
                    <div className="flex gap-2">
                      {apt.status === 'pending' && (
                        <>
                          <Button size="sm" onClick={() => transition(apt._id, 'confirmed')}><CheckCircle2 className="h-4 w-4 ml-1" /> اعتماد</Button>
                          <Button size="sm" variant="outline" className="text-destructive" onClick={() => transition(apt._id, 'rejected')}><XCircle className="h-4 w-4 ml-1" /> رفض</Button>
                        </>
                      )}
                      {apt.status === 'confirmed' && (
                        <>
                          <Button size="sm" variant="secondary" onClick={() => transition(apt._id, 'checked_in')}><DoorOpen className="h-4 w-4 ml-1" /> تسجيل حضور</Button>
                          <Button size="sm" variant="ghost" onClick={() => transition(apt._id, 'no_show')}><UserX className="h-4 w-4 ml-1" /> لم يحضر</Button>
                        </>
                      )}
                      {!['cancelled', 'rejected', 'completed'].includes(apt.status) && (
                        <Button size="sm" variant="ghost" className="text-destructive"
                          onClick={() => {
                            const reason = window.prompt('سبب الإلغاء:');
                            if (reason !== null) transition(apt._id, 'cancelled', { cancellationReason: reason });
                          }}
                        >
                          <CalendarX2 className="h-4 w-4 ml-1" /> إلغاء
                        </Button>
                      )}
                      {canCreateInvoice && apt.status === 'completed' && !apt.isPaid && (
                        <Button size="sm" variant="outline" onClick={() => generateVisitInvoice(apt._id)}>
                          <FileText className="h-4 w-4 ml-1" /> فاتورة الزيارة
                        </Button>
                      )}
                      {canRecordPayment && apt.amount !== undefined && !apt.isPaid && !['cancelled', 'rejected'].includes(apt.status) && (
                        <Button size="sm" variant="outline" className="text-green-700 border-green-300 hover:bg-green-50"
                          onClick={() => collectPayment(apt._id)}>
                          <Banknote className="h-4 w-4 ml-1" /> تحصيل
                        </Button>
                      )}
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
