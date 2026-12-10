'use client';
import RowActions from '@/components/shared/RowActions';
import { DATE_LOCALE, NUMBER_LOCALE } from '@/lib/format';

import { useCallback, useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Modal } from '@/components/ui/modal';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import Pagination, { PaginationState } from '@/components/shared/Pagination';
import { treasuryApi } from '@/lib/api';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';
import { useAppSelector } from '@/hooks/redux';
import toast from 'react-hot-toast';
import { MonitorCheck, PlusCircle, Lock, Unlock, CheckCircle } from 'lucide-react';

interface Session {
  _id: string;
  sessionNumber: string;
  drawer?: { drawerNumber: string; drawerName: string };
  cashier?: { name: string };
  status: string;
  openingBalance: number;
  closingBalance?: number;
  actualClosingBalance?: number;
  openedAt: string;
  closedAt?: string;
}

interface DrawerOption {
  _id: string;
  drawerNumber: string;
  drawerName: string;
}

const statusBadge = (s: string) => {
  const map: Record<string, { label: string; variant: 'default' | 'secondary' | 'destructive' | 'outline' }> = {
    open: { label: 'مفتوح', variant: 'default' },
    closed: { label: 'مغلق', variant: 'secondary' },
    reconciled: { label: 'مُسوّى', variant: 'outline' },
  };
  const info = map[s] || { label: s, variant: 'secondary' as const };
  return <Badge variant={info.variant}>{info.label}</Badge>;
};

export default function SessionManager() {
  const user = useAppSelector((s) => s.auth.user);
  const canOpen = hasPermission(user?.permissions, PERMISSIONS.TREASURY_OPEN_SESSION);
  const canClose = hasPermission(user?.permissions, PERMISSIONS.TREASURY_CLOSE_SESSION);
  const canReconcile = hasPermission(user?.permissions, PERMISSIONS.TREASURY_RECONCILE);

  const [rows, setRows] = useState<Session[]>([]);
  const [pagination, setPagination] = useState<PaginationState>({ page: 1, pages: 1, total: 0 });
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);

  const [drawers, setDrawers] = useState<DrawerOption[]>([]);
  const [openDrawerId, setOpenDrawerId] = useState('');
  const [openingBalance, setOpeningBalance] = useState('');
  const [openFormOpen, setOpenFormOpen] = useState(false);

  const [closeTarget, setCloseTarget] = useState<Session | null>(null);
  const [actualClosingBalance, setActualClosingBalance] = useState('');

  const load = useCallback(() => {
    setLoading(true);
    const params: Record<string, string | number> = { page, limit: 20 };
    if (statusFilter) params.status = statusFilter;
    treasuryApi.listSessions(params)
      .then((res) => {
        setRows(res.data.sessions || []);
        setPagination({
          page: res.data.pagination?.page || page,
          pages: res.data.pagination?.pages || 1,
          total: res.data.pagination?.total || 0,
        });
      })
      .catch(() => toast.error('تعذر تحميل الجلسات'))
      .finally(() => setLoading(false));
  }, [page, statusFilter]);

  useEffect(() => { void load(); }, [load]);

  const loadDrawers = useCallback(async () => {
    try {
      const res = await treasuryApi.listDrawers({ status: 'active', limit: 100 });
      setDrawers(res.data.drawers || []);
    } catch { /* empty */ }
  }, []);

  useEffect(() => { if (openFormOpen) void loadDrawers(); }, [openFormOpen, loadDrawers]);

  const submitOpenSession = async () => {
    if (!openDrawerId) return toast.error('اختر الخزنة');
    const bal = Number(openingBalance);
    if (!Number.isFinite(bal) || bal < 0) return toast.error('أدخل رصيد افتتاح صحيح');
    try {
      await treasuryApi.openSession({ drawerId: openDrawerId, openingBalance: bal });
      toast.success('تم فتح الجلسة بنجاح');
      setOpenFormOpen(false);
      setOpenDrawerId('');
      setOpeningBalance('');
      void load();
    } catch (e: unknown) {
      const msg = (e as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(msg || 'خطأ في فتح الجلسة');
    }
  };

  const submitCloseSession = async () => {
    if (!closeTarget) return;
    const bal = Number(actualClosingBalance);
    if (!Number.isFinite(bal) || bal < 0) return toast.error('أدخل الرصيد الفعلي');
    try {
      await treasuryApi.closeSession(closeTarget._id, { actualClosingBalance: bal });
      toast.success('تم إغلاق الجلسة بنجاح');
      setCloseTarget(null);
      setActualClosingBalance('');
      void load();
    } catch (e: unknown) {
      const msg = (e as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(msg || 'خطأ في إغلاق الجلسة');
    }
  };

  const handleReconcile = async (s: Session) => {
    try {
      await treasuryApi.reconcileSession(s._id);
      toast.success('تم التسوية بنجاح');
      void load();
    } catch (e: unknown) {
      const msg = (e as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(msg || 'خطأ في التسوية');
    }
  };

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle className="text-base flex items-center gap-2">
          <MonitorCheck className="h-5 w-5 text-primary" /> جلسات الخزينة
        </CardTitle>
        {canOpen && (
          <Button size="sm" onClick={() => setOpenFormOpen(true)}>
            <PlusCircle className="h-4 w-4 mr-1" /> جلسة جديدة
          </Button>
        )}
      </CardHeader>
      <CardContent>
        <div className="flex flex-wrap gap-3 mb-4">
          <Select
            placeholder="كل الحالات"
            value={statusFilter}
            onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
            options={[
              { value: '', label: 'كل الحالات' },
              { value: 'open', label: 'مفتوح' },
              { value: 'closed', label: 'مغلق' },
              { value: 'reconciled', label: 'مُسوّى' },
            ]}
            className="max-w-[180px]"
          />
        </div>

        {loading ? (
          <div className="py-12 text-center text-muted-foreground">جارٍ التحميل...</div>
        ) : rows.length === 0 ? (
          <div className="py-12 text-center text-muted-foreground">لا توجد جلسات مسجلة</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-muted-foreground">
                  <th className="text-right py-2 px-3 font-medium">رقم الجلسة</th>
                  <th className="text-right py-2 px-3 font-medium">الخزنة</th>
                  <th className="text-right py-2 px-3 font-medium">الكاشير</th>
                  <th className="text-right py-2 px-3 font-medium">الرصيد الافتتاحي</th>
                  <th className="text-right py-2 px-3 font-medium">الحالة</th>
                  <th className="text-right py-2 px-3 font-medium">وقت الإغلاق</th>
                  <th className="text-right py-2 px-3 font-medium">إجراءات</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((s) => (
                  <tr key={s._id} className="border-b hover:bg-muted/30">
                    <td className="py-2 px-3 font-mono">{s.sessionNumber}</td>
                    <td className="py-2 px-3">{s.drawer?.drawerName || '—'}</td>
                    <td className="py-2 px-3">{s.cashier?.name || '—'}</td>
                    <td className="py-2 px-3">{Number(s.openingBalance).toLocaleString(NUMBER_LOCALE)}</td>
                    <td className="py-2 px-3">{statusBadge(s.status)}</td>
                    <td className="py-2 px-3">{s.closedAt ? new Date(s.closedAt).toLocaleString(DATE_LOCALE) : '—'}</td>
                    <td className="py-2 px-3"><RowActions>
                        {s.status === 'open' && canClose && (
                          <Button variant="ghost" size="sm" onClick={() => setCloseTarget(s)}>
                            <Lock className="h-3.5 w-3.5" />
                          </Button>
                        )}
                        {s.status === 'closed' && canReconcile && (
                          <Button variant="ghost" size="sm" onClick={() => handleReconcile(s)}>
                            <CheckCircle className="h-3.5 w-3.5" />
                          </Button>
                        )}
                      </RowActions>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <Pagination {...pagination} onChange={setPage} label="جلسة" />
      </CardContent>

      <Modal isOpen={openFormOpen} onClose={() => setOpenFormOpen(false)} title="فتح جلسة جديدة">
        <div className="space-y-4">
          <Select
            label="اختر الخزنة"
            placeholder="اختر خزنة..."
            value={openDrawerId}
            onChange={(e) => setOpenDrawerId(e.target.value)}
            options={drawers.map((d) => ({ value: d._id, label: `${d.drawerNumber} — ${d.drawerName}` }))}
          />
          <Input type="number" min="0" step="0.01" placeholder="الرصيد الافتتاحي" value={openingBalance} onChange={(e) => setOpeningBalance(e.target.value)} />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setOpenFormOpen(false)}>إلغاء</Button>
            <Button onClick={submitOpenSession}>فتح الجلسة</Button>
          </div>
        </div>
      </Modal>

      <Modal isOpen={!!closeTarget} onClose={() => { setCloseTarget(null); setActualClosingBalance(''); }} title="إغلاق الجلسة">
        <div className="space-y-4">
          {closeTarget && (
            <div className="text-sm text-muted-foreground">
              جلسة <span className="font-semibold">{closeTarget.sessionNumber}</span> — الرصيد الافتتاحي: {Number(closeTarget.openingBalance).toLocaleString(NUMBER_LOCALE)}
            </div>
          )}
          <Input type="number" min="0" step="0.01" placeholder="الرصيد الفعلي في الخزنة" value={actualClosingBalance} onChange={(e) => setActualClosingBalance(e.target.value)} />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => { setCloseTarget(null); setActualClosingBalance(''); }}>إلغاء</Button>
            <Button onClick={submitCloseSession}>إغلاق الجلسة</Button>
          </div>
        </div>
      </Modal>
    </Card>
  );
}
