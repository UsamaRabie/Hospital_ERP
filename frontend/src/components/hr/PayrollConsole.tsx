'use client';
import RowActions from '@/components/shared/RowActions';
import { DATE_LOCALE, NUMBER_LOCALE } from '@/lib/format';

import { useCallback, useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Modal } from '@/components/ui/modal';
import { Input } from '@/components/ui/input';
import Pagination, { PaginationState } from '@/components/shared/Pagination';
import { hrApi, hrPhase15Api } from '@/lib/api';
import { hasAnyPermission, hasPermission, PERMISSIONS } from '@/lib/permissions';
import { useAppSelector } from '@/hooks/redux';
import toast from 'react-hot-toast';
import { BanknoteIcon, Calculator, CheckCircle2, FileSpreadsheet, Lock, PlusCircle, Send, Wallet } from 'lucide-react';
import PayrollAdjustmentsPanel from './PayrollAdjustmentsPanel';

interface PeriodRow {
  _id: string;
  periodNumber: string;
  from: string;
  to: string;
  status: string;
  notes?: string;
}

interface RecordRow {
  _id: string;
  status: string;
  grossSalary?: number;
  totalDeductions?: number;
  netSalary?: number;
  employee?: { name?: string; employeeCode?: string };
  canSeeMoney?: boolean;
}

const periodStatusVariant: Record<string, 'default' | 'secondary' | 'destructive' | 'outline'> = {
  open: 'outline',
  calculating: 'secondary',
  calculated: 'secondary',
  approved: 'default',
  paid: 'default',
  closed: 'destructive',
};

const periodStatusText: Record<string, string> = {
  open: 'مفتوحة',
  calculating: 'قيد الاحتساب',
  calculated: 'محتسبة',
  approved: 'معتمدة',
  paid: 'مدفوعة',
  closed: 'مغلقة',
};

export default function PayrollConsole() {
  const user = useAppSelector((s) => s.auth.user);
  const canCalculate = hasPermission(user?.permissions, PERMISSIONS.HR_PAYROLL_CALCULATE);
  const canApprove = hasPermission(user?.permissions, PERMISSIONS.HR_PAYROLL_APPROVE);
  const canPay = hasPermission(user?.permissions, PERMISSIONS.HR_PAYROLL_PAY);
  const canPost = hasPermission(user?.permissions, PERMISSIONS.HR_PAYROLL_POST);
  const canViewRecords = hasPermission(user?.permissions, PERMISSIONS.HR_PAYROLL_VIEW);

  const [periods, setPeriods] = useState<PeriodRow[]>([]);
  const [activePeriod, setActivePeriod] = useState<PeriodRow | null>(null);
  const [records, setRecords] = useState<RecordRow[]>([]);
  const [recordPage, setRecordPage] = useState<PaginationState>({ page: 1, pages: 1, total: 0 });
  const [loading, setLoading] = useState(true);
  const [recordsLoading, setRecordsLoading] = useState(false);

  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState({ from: '', to: '', notes: '' });

  const [payslipFor, setPayslipFor] = useState<RecordRow | null>(null);
  const [payslip, setPayslip] = useState<Record<string, unknown> | null>(null);

  const [postingState, setPostingState] = useState<Record<string, unknown> | null>(null);
  const [postFor, setPostFor] = useState<PeriodRow | null>(null);
  const [selectedRecord, setSelectedRecord] = useState<RecordRow | null>(null);
  const [showAdjustments, setShowAdjustments] = useState(false);

  const loadPeriods = useCallback(async () => {
    setLoading(true);
    try {
      const res = await hrApi.payrollPeriods({ limit: 50 });
      setPeriods(((res.data as { periods?: PeriodRow[] }).periods) || ((res.data as { items?: PeriodRow[] }).items) || []);
    } catch {
      toast.error('تعذر تحميل الدورات');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadRecords = useCallback(async (periodId: string, page: number) => {
    setRecordsLoading(true);
    try {
      const res = await hrApi.payrollRecords({ periodId, page, limit: 15 });
      const d = res.data as { items?: RecordRow[]; pagination?: PaginationState };
      setRecords(d.items || []);
      if (d.pagination) setRecordPage(d.pagination);
    } catch {
      toast.error('تعذر تحميل سجلات الرواتب');
    } finally {
      setRecordsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPeriods();
  }, [loadPeriods]);

  useEffect(() => {
    if (activePeriod) void loadRecords(activePeriod._id, recordPage.page);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activePeriod, recordPage.page]);

  const runAction = async (period: PeriodRow, action: 'calculate' | 'approve' | 'pay' | 'close') => {
    const busyMsg = action === 'calculate' ? 'جارٍ احتساب رواتب كل الموظفين... قد يستغرق دقيقة' : '';
    if (busyMsg) toast.loading(busyMsg, { id: 'payroll-action', duration: 60000 });
    try {
      let r;
      if (action === 'calculate') r = await hrApi.calculatePeriod(period._id);
      else if (action === 'approve') r = await hrApi.approvePeriod(period._id);
      else if (action === 'pay') r = await hrApi.payPeriod(period._id);
      else r = await hrApi.closePeriod(period._id);
      toast.dismiss('payroll-action');
      const newlyPosted = (r.data as { newlyPosted?: number })?.newlyPosted;
      toast.success(action === 'pay' && typeof newlyPosted === 'number'
        ? `تم ترحيل ${newlyPosted} قيد راتب`
        : 'تم تنفيذ العملية بنجاح');
      void loadPeriods();
      if (action !== 'close') void loadRecords(period._id, 1);
    } catch (err: unknown) {
      toast.dismiss('payroll-action');
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(msg || 'فشلت العملية');
    }
  };

  const submitCreate = async () => {
    if (!form.from || !form.to) return toast.error('حدد بداية ونهاية الدورة');
    try {
      await hrApi.createPayrollPeriod({ from: form.from, to: form.to, notes: form.notes || undefined });
      toast.success('تم إنشاء الدورة');
      setCreateOpen(false);
      void loadPeriods();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(msg || 'تعذر إنشاء الدورة');
    }
  };

  const openPayslip = async (row: RecordRow) => {
    setPayslipFor(row);
    try {
      const res = await hrApi.payslip(row._id);
      setPayslip((res.data as { payslip?: Record<string, unknown>; record?: Record<string, unknown> }).payslip ?? (res.data as Record<string, unknown>).record ?? res.data);
    } catch {
      toast.error('تعذر تحميل قسيمة الراتب');
    }
  };

  const postPayroll = async (period: PeriodRow) => {
    try {
      const res = await hrPhase15Api.postPeriod(period._id);
      setPostFor(period);
      setPostingState((res.data as { posting?: Record<string, unknown> }).posting || res.data);
      toast.success('تم ترحيل الدورة إلى القيود المالية');
      void loadPeriods();
      void loadRecords(period._id, 1);
    } catch (err: unknown) {
      const d = (err as { response?: { data?: { code?: string; message?: string } } })?.response?.data;
      if (d?.code === 'PAYROLL_ACCOUNTS_NOT_CONFIGURED') {
        toast.error(d.message || 'حسابات الرواتب غير مهيأة - عيّن حسابات القيود المالية أولاً');
      } else {
        toast.error(d?.message || 'تعذر ترحيل الدورة');
      }
    }
  };

  const nextAction = (p: PeriodRow) => {
    if (!canCalculate) return null;
    switch (p.status) {
      case 'open':
        return { label: 'احتساب', icon: Calculator, run: 'calculate' as const, variant: 'default' as const };
      case 'calculated':
        return { label: 'اعتماد', icon: CheckCircle2, run: 'approve' as const, variant: 'outline' as const };
      case 'approved':
        return { label: 'صرف', icon: Wallet, run: 'pay' as const, variant: 'default' as const };
      case 'paid':
        return { label: 'إغلاق', icon: Lock, run: 'close' as const, variant: 'outline' as const };
      default:
        return null;
    }
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <CardTitle className="flex items-center gap-2 text-lg"><FileSpreadsheet className="h-5 w-5 text-primary" /> دورات الرواتب</CardTitle>
          {canCalculate && (
            <Button size="sm" onClick={() => setCreateOpen(true)}><PlusCircle className="h-4 w-4 ml-1" /> دورة جديدة</Button>
          )}
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {loading ? (
              <p className="text-sm text-muted-foreground py-4">جارٍ التحميل...</p>
            ) : periods.length === 0 ? (
              <p className="text-sm text-muted-foreground py-4">لا توجد دورات - أنشئ أول دورة</p>
            ) : (
              periods.map((p) => {
                const action = nextAction(p);
                const canPostPeriod = canPost && p.status === 'approved';
                return (
                  <div
                    key={p._id}
                    onClick={() => { setActivePeriod(p); setRecordPage({ page: 1, pages: 1, total: 0 }); setSelectedRecord(null); setShowAdjustments(false); }}
                    className={`rounded-lg border p-3 cursor-pointer transition-colors hover:border-primary/50 ${activePeriod?._id === p._id ? 'border-primary ring-1 ring-primary/30' : ''}`}
                  >
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="font-mono text-xs">{p.periodNumber}</span>
                      <Badge variant={periodStatusVariant[p.status] || 'outline'}>{periodStatusText[p.status] || p.status}</Badge>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {new Date(p.from).toLocaleDateString(DATE_LOCALE)} - {new Date(p.to).toLocaleDateString(DATE_LOCALE)}
                    </p>
                    {action && (
                      <Button
                        size="sm"
                        variant={action.variant}
                        className="mt-2 w-full"
                        onClick={(e) => { e.stopPropagation(); void runAction(p, action.run); }}
                      >
                        <action.icon className="h-3.5 w-3.5 ml-1" /> {action.label}
                      </Button>
                    )}
                    {canPostPeriod && (
                      <Button size="sm" variant="outline" className={action ? "mt-1 w-full" : "mt-2 w-full"} onClick={(e) => { e.stopPropagation(); void postPayroll(p); }}>
                        <Send className="h-3.5 w-3.5 ml-1" /> ترحيل الدورة
                      </Button>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </CardContent>
      </Card>

      {canViewRecords && activePeriod && (
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">سجلات دورة {activePeriod.periodNumber}</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-right text-muted-foreground border-b">
                    <th className="py-2 px-3">الموظف</th>
                    <th className="py-2 px-3">الحالة</th>
                    <th className="py-2 px-3">الإجمالي</th>
                    <th className="py-2 px-3">الاستقطاعات</th>
                    <th className="py-2 px-3">الصافي</th>
                    <th className="py-2 px-3"></th>
                  </tr>
                </thead>
                <tbody>
                  {recordsLoading ? (
                    <tr><td colSpan={6} className="py-8 text-center text-muted-foreground">جارٍ التحميل...</td></tr>
                  ) : records.length === 0 ? (
                    <tr><td colSpan={6} className="py-8 text-center text-muted-foreground">لا توجد سجلات - نفّذ الاحتساب أولاً</td></tr>
                  ) : (
                    records.map((row) => (
                      <tr key={row._id} className="border-b last:border-0 hover:bg-muted/40">
                        <td className="py-2 px-3">{row.employee?.name}<span className="block text-xs text-muted-foreground font-mono">{row.employee?.employeeCode}</span></td>
                        <td className="py-2 px-3">
                          <Badge variant={row.status === 'paid' ? 'default' : row.status === 'approved' ? 'secondary' : 'outline'}>
                            {row.status === 'paid' ? 'مدفوع' : row.status === 'approved' ? 'معتمد' : row.status === 'calculated' ? 'محتسب' : row.status}
                          </Badge>
                        </td>
                        <td className="py-2 px-3">{typeof row.grossSalary === 'number' ? row.grossSalary.toLocaleString(NUMBER_LOCALE) : '•••'}</td>
                        <td className="py-2 px-3">{typeof row.totalDeductions === 'number' ? row.totalDeductions.toLocaleString(NUMBER_LOCALE) : '•••'}</td>
                        <td className="py-2 px-3 font-medium">{typeof row.netSalary === 'number' ? row.netSalary.toLocaleString(NUMBER_LOCALE) : '•••'}</td>
                        <td className="py-2 px-3"><RowActions>
                          <Button variant="ghost" size="sm" onClick={() => void openPayslip(row)}>
                            <BanknoteIcon className="h-4 w-4" />
                          </Button>
                        </RowActions></td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            <Pagination {...recordPage} onChange={(page) => setRecordPage((p) => ({ ...p, page }))} />
          </CardContent>
        </Card>
      )}

      {!hasAnyPermission(user?.permissions, [PERMISSIONS.HR_PAYROLL_VIEW]) && null}

      <Modal isOpen={createOpen} onClose={() => setCreateOpen(false)} title="دورة رواتب جديدة" size="sm">
        <div className="space-y-3">
          <Input label="من *" type="date" value={form.from} onChange={(e) => setForm({ ...form, from: e.target.value })} />
          <Input label="إلى *" type="date" value={form.to} onChange={(e) => setForm({ ...form, to: e.target.value })} />
          <Input label="ملاحظات" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
        </div>
        <div className="flex justify-end gap-2 mt-4">
          <Button variant="outline" onClick={() => setCreateOpen(false)}>إلغاء</Button>
          <Button onClick={() => void submitCreate()}>إنشاء</Button>
        </div>
      </Modal>

      <Modal isOpen={!!payslipFor} onClose={() => { setPayslipFor(null); setPayslip(null); }} title={`قسيمة راتب - ${payslipFor?.employee?.name ?? ''}`} size="lg">
        {payslip ? (
          <pre className="text-xs bg-muted rounded-lg p-3 overflow-x-auto" dir="ltr">{JSON.stringify(payslip, null, 2)}</pre>
        ) : (
          <p className="text-sm text-muted-foreground py-6 text-center">جارٍ التحميل...</p>
        )}
      </Modal>
    </div>
  );
}
