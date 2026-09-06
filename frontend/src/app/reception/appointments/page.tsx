'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { DashboardLayout } from '@/components/shared/DashboardLayout';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Select } from '@/components/ui/select';
import { appointmentApi, visitApi, invoicesApi } from '@/lib/api';
import type { IAppointment } from '@/types';
import toast from 'react-hot-toast';
import { CheckCircle2, XCircle, DoorOpen, UserX, CalendarX2, Banknote, FileText } from 'lucide-react';

const statusMeta: Record<string, { label: string; className: string }> = {
  pending: { label: 'Ø¨Ø§Ù†ØªØ¸Ø§Ø± Ø§Ù„Ø§Ø¹ØªÙ…Ø§Ø¯', className: 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300' },
  confirmed: { label: 'Ù…Ø¤ÙƒØ¯', className: 'bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300' },
  checked_in: { label: 'Ø­Ø§Ø¶Ø±', className: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900/30 dark:text-indigo-300' },
  in_consultation: { label: 'Ù‚ÙŠØ¯ Ø§Ù„ÙƒØ´Ù', className: 'bg-purple-100 text-purple-800 dark:bg-purple-900/30 dark:text-purple-300' },
  completed: { label: 'Ù…ÙƒØªÙ…Ù„', className: 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300' },
  cancelled: { label: 'Ù…Ù„ØºÙŠ', className: 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300' },
  rejected: { label: 'Ù…Ø±ÙÙˆØ¶', className: 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300' },
  rescheduled: { label: 'Ù…Ø¹Ø§Ø¯ Ø¬Ø¯ÙˆÙ„ØªÙ‡', className: 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300' },
  no_show: { label: 'Ù„Ù… ÙŠØ­Ø¶Ø±', className: 'bg-orange-100 text-orange-800 dark:bg-orange-900/30 dark:text-orange-300' },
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

  const transition = async (id: string, status: string, extra?: any) => {
    try {
      await appointmentApi.updateStatus(id, { status, ...extra });
      toast.success('ØªÙ… ØªØ­Ø¯ÙŠØ« Ø­Ø§Ù„Ø© Ø§Ù„Ù…ÙˆØ¹Ø¯');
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
        toast.error('Ù„Ø§ ØªÙˆØ¬Ø¯ ÙØ§ØªÙˆØ±Ø© Ù…Ø±ØªØ¨Ø·Ø© Ø¨Ù‡Ø°Ø§ Ø§Ù„Ù…ÙˆØ¹Ø¯');
        return;
      }
      if (inv.balance <= 0) {
        toast.success('Ø§Ù„ÙØ§ØªÙˆØ±Ø© Ù…Ø³Ø¯Ø¯Ø© Ø¨Ø§Ù„ÙƒØ§Ù…Ù„');
        load();
        return;
      }
      await invoicesApi.pay(inv._id, {
        amount: inv.balance,
        method: 'cash',
        idempotencyKey: `reception-${appointmentId}-${inv._id}`,
      });
      toast.success('ØªÙ… ØªØ³Ø¬ÙŠÙ„ Ø§Ù„ØªØ­ØµÙŠÙ„ ÙˆØ¥ØµØ¯Ø§Ø± Ø§Ù„Ø¥ÙŠØµØ§Ù„');
      load();
    } catch { /* handled */ }
  };

  /* Phase 5 â€” invoice from the completed clinical encounter.
     Idempotent: if a bill already exists the server returns it untouched. */
  const generateVisitInvoice = async (appointmentId: string) => {
    try {
      const ctx = await visitApi.getByAppointment(appointmentId);
      const v = ctx.data?.visit;
      if (!v) {
        toast.error('Ù„Ø§ ØªÙˆØ¬Ø¯ Ø²ÙŠØ§Ø±Ø© Ù…ÙˆØ«Ù‚Ø© Ù„Ù‡Ø°Ø§ Ø§Ù„Ù…ÙˆØ¹Ø¯');
        return;
      }
      if (v.status !== 'completed') {
        toast.error('Ø§Ù„Ø²ÙŠØ§Ø±Ø© Ù„Ù… ØªÙÙƒÙ…Ù„ Ø·Ø¨ÙŠØ§Ù‹ Ø¨Ø¹Ø¯');
        return;
      }
      if (ctx.data?.invoice) {
        toast.success(`Ø§Ù„ÙØ§ØªÙˆØ±Ø© ${ctx.data.invoice.invoiceNumber} Ù…ÙˆØ¬ÙˆØ¯Ø© Ù…Ø³Ø¨Ù‚Ø§Ù‹ â€” Ø§Ù„Ø±ØµÙŠØ¯ ${ctx.data.invoice.balance ?? 0}`);
        return;
      }
      const res = await visitApi.generateInvoice(v._id);
      const warnings: string[] = res.data?.warnings || [];
      if (warnings.length) toast(warnings[0], { icon: 'âš ï¸' });
      else toast.success(`ØªÙ… Ø¥Ù†Ø´Ø§Ø¡ Ø§Ù„ÙØ§ØªÙˆØ±Ø© ${res.data?.invoice?.invoiceNumber}`);
    } catch { /* handled */ }
  };

  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'receptionist', 'nurse']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold">Ø¬Ù…ÙŠØ¹ Ø§Ù„Ù…ÙˆØ§Ø¹ÙŠØ¯</h1>
          <p className="text-muted-foreground mt-1 text-sm">Ø¥Ø¯Ø§Ø±Ø© ÙˆØ§Ø¹ØªÙ…Ø§Ø¯ Ø­Ø¬ÙˆØ²Ø§Øª Ø§Ù„Ù…Ø³ØªØ´ÙÙ‰</p>
        </div>

        <div className="flex flex-wrap gap-3">
          <div className="w-48">
            <Select
              value={statusFilter}
              onChange={(e: any) => setStatusFilter(e.target.value)}
              options={[
                { value: '', label: 'ÙƒÙ„ Ø§Ù„Ø­Ø§Ù„Ø§Øª' },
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
          <Card><CardContent className="p-10 text-center text-muted-foreground">Ù„Ø§ ØªÙˆØ¬Ø¯ Ù…ÙˆØ§Ø¹ÙŠØ¯ Ù…Ø·Ø§Ø¨Ù‚Ø©</CardContent></Card>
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
                        {doctorName} â€¢ {new Date(apt.date).toLocaleDateString('ar-EG')} â€¢ {apt.startTime}-{apt.endTime}
                        {apt.source ? ` â€¢ ${apt.source === 'online' ? 'Ø£ÙˆÙ†Ù„Ø§ÙŠÙ†' : apt.source === 'reception' ? 'Ø§Ø³ØªÙ‚Ø¨Ø§Ù„' : apt.source}` : ''}
                      </p>
                      {apt.reason && <p className="text-xs text-muted-foreground mt-1 line-clamp-1">{apt.reason}</p>}
                    </div>
                    <span className={`px-2.5 py-1 rounded-full text-xs font-medium ${meta.className}`}>{meta.label}</span>
                    {apt.isPaid && (
                      <span className="px-2.5 py-1 rounded-full text-xs font-medium bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300">
                        Ù…Ø¯ÙÙˆØ¹{apt.paymentMethod === 'cash' ? ' â€¢ Ù†Ù‚Ø¯Ø§Ù‹' : ''}
                      </span>
                    )}
                    <div className="flex gap-2">
                      {apt.status === 'pending' && (
                        <>
                          <Button size="sm" onClick={() => transition(apt._id, 'confirmed')}><CheckCircle2 className="h-4 w-4 ml-1" /> Ø§Ø¹ØªÙ…Ø§Ø¯</Button>
                          <Button size="sm" variant="outline" className="text-destructive" onClick={() => transition(apt._id, 'rejected')}><XCircle className="h-4 w-4 ml-1" /> Ø±ÙØ¶</Button>
                        </>
                      )}
                      {apt.status === 'confirmed' && (
                        <>
                          <Button size="sm" variant="secondary" onClick={() => transition(apt._id, 'checked_in')}><DoorOpen className="h-4 w-4 ml-1" /> ØªØ³Ø¬ÙŠÙ„ Ø­Ø¶ÙˆØ±</Button>
                          <Button size="sm" variant="ghost" onClick={() => transition(apt._id, 'no_show')}><UserX className="h-4 w-4 ml-1" /> Ù„Ù… ÙŠØ­Ø¶Ø±</Button>
                        </>
                      )}
                      {!['cancelled', 'rejected', 'completed'].includes(apt.status) && (
                        <Button size="sm" variant="ghost" className="text-destructive"
                          onClick={() => {
                            const reason = window.prompt('Ø³Ø¨Ø¨ Ø§Ù„Ø¥Ù„ØºØ§Ø¡:');
                            if (reason !== null) transition(apt._id, 'cancelled', { cancellationReason: reason });
                          }}
                        >
                          <CalendarX2 className="h-4 w-4 ml-1" /> Ø¥Ù„ØºØ§Ø¡
                        </Button>
                      )}
                      {apt.status === 'completed' && !apt.isPaid && (
                        <Button size="sm" variant="outline" onClick={() => generateVisitInvoice(apt._id)}>
                          <FileText className="h-4 w-4 ml-1" /> ÙØ§ØªÙˆØ±Ø© Ø§Ù„Ø²ÙŠØ§Ø±Ø©
                        </Button>
                      )}
                      {apt.amount !== undefined && !apt.isPaid && !['cancelled', 'rejected'].includes(apt.status) && (
                        <Button size="sm" variant="outline" className="text-green-700 border-green-300 hover:bg-green-50"
                          onClick={() => collectPayment(apt._id)}>
                          <Banknote className="h-4 w-4 ml-1" /> ØªØ­ØµÙŠÙ„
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
