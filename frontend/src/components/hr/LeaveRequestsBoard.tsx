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
import { hrApi } from '@/lib/api';
import { hasAnyPermission, hasPermission, PERMISSIONS } from '@/lib/permissions';
import { useAppSelector } from '@/hooks/redux';
import toast from 'react-hot-toast';
import { CalendarOff, CheckCircle2, XCircle } from 'lucide-react';

interface LeaveRequestRow {
  _id: string;
  status: string;
  startDate: string;
  endDate: string;
  requestedDays: number;
  paid?: boolean;
  createdAt: string;
  employee?: { name?: string; employeeCode?: string };
  leaveType?: { name?: string; code?: string };
}

interface BalanceRow {
  _id: string;
  year: number;
  allocatedDays: number;
  carryOverDays: number;
  usedDays: number;
  pendingDays: number;
  leaveType?: { name?: string };
  employee?: { name?: string; employeeCode?: string };
}

const requestStatusLabels: Record<string, 'default' | 'secondary' | 'destructive' | 'outline'> = {
  pending: 'secondary',
  approved: 'default',
  rejected: 'destructive',
  cancelled: 'outline',
};

const statusText: Record<string, string> = {
  pending: 'قيد الانتظار',
  approved: 'معتمدة',
  rejected: 'مرفوضة',
  cancelled: 'ملغاة',
  draft: 'مسودة',
};

export default function LeaveRequestsBoard() {
  const user = useAppSelector((s) => s.auth.user);
  const canApprove = hasPermission(user?.permissions, PERMISSIONS.HR_LEAVE_APPROVE);
  const canViewAll = hasPermission(user?.permissions, PERMISSIONS.HR_LEAVE_VIEW);

  const [rows, setRows] = useState<LeaveRequestRow[]>([]);
  const [pageState, setPageState] = useState<PaginationState>({ page: 1, pages: 1, total: 0 });
  const [statusFilter, setStatusFilter] = useState('pending');
  const [loading, setLoading] = useState(true);

  const [balances, setBalances] = useState<BalanceRow[]>([]);
  const [balanceYear, setBalanceYear] = useState(new Date().getFullYear());
  const [balanceEmpId, setBalanceEmpId] = useState('');
  const [employees, setEmployees] = useState<Array<{ _id: string; name: string; employeeCode?: string }>>([]);

  const [rejectFor, setRejectFor] = useState<LeaveRequestRow | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  const loadRequests = useCallback(async () => {
    setLoading(true);
    try {
      const res = await hrApi.leaveRequests({ status: statusFilter || undefined, page: pageState.page, limit: 10 });
      const d = res.data as { items?: LeaveRequestRow[]; pagination?: PaginationState };
      setRows(d.items || []);
      if (d.pagination) setPageState(d.pagination);
    } catch {
      toast.error('تعذر تحميل طلبات الإجازة');
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusFilter, pageState.page]);

  const loadBalances = useCallback(async () => {
    try {
      const res = await hrApi.balances({ year: balanceYear, employeeId: balanceEmpId || undefined });
      setBalances(((res.data as { items?: BalanceRow[] }).items) || []);
    } catch {
      /* balances optional */
    }
  }, [balanceYear, balanceEmpId]);

  useEffect(() => {
    void loadRequests();
  }, [loadRequests]);

  useEffect(() => {
    void loadBalances();
    hrApi.employees({ limit: 200 })
      .then((r) => setEmployees(((r.data as { employees?: Array<{ _id: string; name: string; employeeCode?: string }> }).employees) || []))
      .catch(() => undefined);
  }, [loadBalances]);

  const act = async (row: LeaveRequestRow, action: 'approve' | 'cancel') => {
    try {
      if (action === 'approve') await hrApi.approveLeaveRequest(row._id);
      else await hrApi.cancelLeaveRequest(row._id);
      toast.success(action === 'approve' ? 'تم اعتماد الطلب وخصم الرصيد' : 'تم إلغاء الطلب');
      void loadRequests();
      void loadBalances();
    } catch (err: unknown) {
      const code = (err as { response?: { data?: { code?: string } } })?.response?.data?.code;
      if (code === 'LEAVE_ALREADY_DECIDED') toast.error('سبق اتخاذ قرار على هذا الطلب');
      else toast.error('تعذر تنفيذ العملية');
      void loadRequests();
    }
  };

  const submitReject = async () => {
    if (!rejectFor) return;
    try {
      await hrApi.rejectLeaveRequest(rejectFor._id, rejectReason || undefined);
      toast.success('تم رفض الطلب');
      setRejectFor(null);
      setRejectReason('');
      void loadRequests();
      void loadBalances();
    } catch {
      toast.error('تعذر رفض الطلب');
    }
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <CardTitle className="flex items-center gap-2 text-lg"><CalendarOff className="h-5 w-5 text-primary" /> طلبات الإجازة</CardTitle>
          <Select
            className="w-44"
            value={statusFilter}
            onChange={(e) => { setStatusFilter(e.target.value); setPageState((p) => ({ ...p, page: 1 })); }}
            options={[
              { value: '', label: 'الكل' },
              { value: 'pending', label: 'قيد الانتظار' },
              { value: 'approved', label: 'معتمدة' },
              { value: 'rejected', label: 'مرفوضة' },
              { value: 'cancelled', label: 'ملغاة' },
            ]}
          />
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-right text-muted-foreground border-b">
                  <th className="py-2 px-3">الموظف</th>
                  <th className="py-2 px-3">النوع</th>
                  <th className="py-2 px-3">من - إلى</th>
                  <th className="py-2 px-3">الأيام</th>
                  <th className="py-2 px-3">الحالة</th>
                  <th className="py-2 px-3">إجراءات</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={6} className="py-8 text-center text-muted-foreground">جارٍ التحميل...</td></tr>
                ) : rows.length === 0 ? (
                  <tr><td colSpan={6} className="py-8 text-center text-muted-foreground">لا توجد طلبات</td></tr>
                ) : (
                  rows.map((row) => (
                    <tr key={row._id} className="border-b last:border-0 hover:bg-muted/40">
                      <td className="py-2 px-3">{row.employee?.name}<span className="block text-xs text-muted-foreground font-mono">{row.employee?.employeeCode}</span></td>
                      <td className="py-2 px-3">{row.leaveType?.name || '-'}{row.paid ? '' : <Badge variant="outline" className="mr-1 text-[10px]">بدون راتب</Badge>}</td>
                      <td className="py-2 px-3 text-xs">
                        {new Date(row.startDate).toLocaleDateString(DATE_LOCALE)} - {new Date(row.endDate).toLocaleDateString(DATE_LOCALE)}
                      </td>
                      <td className="py-2 px-3 font-medium">{row.requestedDays}</td>
                      <td className="py-2 px-3"><Badge variant={requestStatusLabels[row.status] || 'outline'}>{statusText[row.status] || row.status}</Badge></td>
                      <td className="py-2 px-3"><RowActions>
                        {canApprove && row.status === 'pending' ? (
                          <div className="flex gap-1.5">
                            <Button size="sm" onClick={() => void act(row, 'approve')}><CheckCircle2 className="h-3.5 w-3.5 ml-1" /> اعتماد</Button>
                            <Button size="sm" variant="destructive" onClick={() => setRejectFor(row)}><XCircle className="h-3.5 w-3.5 ml-1" /> رفض</Button>
                          </div>
                        ) : canViewAll && row.status === 'pending' ? (
                          <span className="text-xs text-muted-foreground">بانتظار المعتمد</span>
                        ) : null}
                      </RowActions></td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <Pagination {...pageState} onChange={(page) => setPageState((p) => ({ ...p, page }))} />
        </CardContent>
      </Card>

      {canViewAll && (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0">
            <CardTitle className="text-lg">أرصدة الإجازات</CardTitle>
            <div className="flex gap-2">
              <Input
                label="السنة"
                type="number"
                value={balanceYear}
                onChange={(e) => setBalanceYear(Number(e.target.value))}
                className="w-28"
              />
              <Select
                label="الموظف"
                className="w-56"
                value={balanceEmpId}
                onChange={(e) => setBalanceEmpId(e.target.value)}
                options={[{ value: '', label: 'الكل' }, ...employees.map((emp) => ({ value: emp._id, label: emp.name }))]}
              />
            </div>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {balances.length === 0 ? (
                <p className="text-sm text-muted-foreground">لا توجد أرصدة لهذا العام</p>
              ) : (
                balances.map((b) => (
                  <div key={b._id} className="rounded-lg border p-3">
                    <p className="font-medium text-sm">{b.employee?.name || '-'}</p>
                    <p className="text-xs text-muted-foreground mb-2">{b.leaveType?.name} - {b.year}</p>
                    <div className="flex justify-between text-xs">
                      <span>المخصص: <strong>{b.allocatedDays}</strong></span>
                      <span>متبقٍ: <strong>{Math.max(0, b.allocatedDays + b.carryOverDays - b.usedDays)}</strong></span>
                      <span>معلق: <strong>{b.pendingDays}</strong></span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {!hasAnyPermission(user?.permissions, [PERMISSIONS.HR_LEAVE_VIEW, PERMISSIONS.HR_LEAVE_APPROVE]) && null}

      <Modal isOpen={!!rejectFor} onClose={() => setRejectFor(null)} title="رفض طلب الإجازة" size="sm">
        <Input label="سبب الرفض (اختياري)" value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} />
        <div className="flex justify-end gap-2 mt-4">
          <Button variant="outline" onClick={() => setRejectFor(null)}>إلغاء</Button>
          <Button variant="destructive" onClick={() => void submitReject()}>تأكيد الرفض</Button>
        </div>
      </Modal>
    </div>
  );
}
