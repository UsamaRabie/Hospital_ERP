'use client';
import RowActions from '@/components/shared/RowActions';

import { useCallback, useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Modal } from '@/components/ui/modal';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import Pagination, { PaginationState } from '@/components/shared/Pagination';
import { inpatientApi } from '@/lib/api';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';
import { useAppSelector } from '@/hooks/redux';
import toast from 'react-hot-toast';
import { ArrowLeftRight, PlusCircle } from 'lucide-react';

interface TransferRow {
  _id: string;
  transferNumber?: string;
  reason?: string;
  status: string;
  admission?: { admissionNumber: string };
  patient?: { name: string; mrn?: string };
  fromWard?: { name: string };
  fromBed?: { bedNumber: string };
  toWard?: { name: string };
  toBed?: { bedNumber: string };
}

const statusMeta: Record<string, { label: string; variant: 'default' | 'destructive' | 'success' | 'outline' }> = {
  requested: { label: 'قيد الطلب', variant: 'outline' },
  approved: { label: 'معتمد', variant: 'success' },
  completed: { label: 'منفذ', variant: 'default' },
  cancelled: { label: 'ملغي', variant: 'destructive' },
};

export default function TransfersManager() {
  const user = useAppSelector((s) => s.auth.user);
  const canRequest = hasPermission(user?.permissions, PERMISSIONS.INPATIENT_TRANSFER_REQUEST) || hasPermission(user?.permissions, PERMISSIONS.INPATIENT_TRANSFER_APPROVE);
  const canApprove = hasPermission(user?.permissions, PERMISSIONS.INPATIENT_TRANSFER_APPROVE);

  const [rows, setRows] = useState<TransferRow[]>([]);
  const [status, setStatus] = useState('');
  const [pageState, setPageState] = useState<PaginationState>({ page: 1, pages: 1, total: 0 });
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await inpatientApi.transfers({ status: status || undefined, page: pageState.page, limit: 10 });
      const d = res.data as { items?: TransferRow[]; pagination?: PaginationState };
      setRows(d.items || []);
      if (d.pagination) setPageState(d.pagination);
    } catch {
      toast.error('تعذر تحميل التحويلات');
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, pageState.page]);

  useEffect(() => { void load(); }, [load]);

  const approve = async (r: TransferRow) => {
    try { await inpatientApi.approveTransfer(r._id); toast.success('تم اعتماد التحويل'); void load(); } catch { toast.error('تعذر اعتماد التحويل'); }
  };
  const complete = async (r: TransferRow) => {
    try { await inpatientApi.completeTransfer(r._id); toast.success('تم تنفيذ التحويل'); void load(); } catch { toast.error('تعذر تنفيذ التحويل'); }
  };
  const cancel = async (r: TransferRow) => {
    const reason = prompt('سبب إلغاء التحويل:')?.trim();
    if (!reason) return;
    try { await inpatientApi.cancelTransfer(r._id, reason); toast.success('تم إلغاء التحويل'); void load(); } catch { toast.error('تعذر إلغاء التحويل'); }
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <CardTitle className="flex items-center gap-2 text-lg"><ArrowLeftRight className="h-5 w-5 text-primary" /> تحويلات الأسرّة</CardTitle>
          <div className="flex items-center gap-2">
            <Select
              label=""
              value={status}
              onChange={(e) => { setStatus(e.target.value); setPageState((p) => ({ ...p, page: 1 })); }}
              options={[
                { value: '', label: 'الكل' },
                { value: 'requested', label: 'قيد الطلب' },
                { value: 'approved', label: 'معتمد' },
                { value: 'completed', label: 'منفذ' },
                { value: 'cancelled', label: 'ملغي' },
              ]}
            />
            {canRequest && (
              <Button size="sm" onClick={() => setCreateOpen(true)}>
                <PlusCircle className="h-4 w-4 ml-1" /> طلب تحويل
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-right text-muted-foreground border-b">
                  <th className="py-2 px-3">المريض</th>
                  <th className="py-2 px-3">من</th>
                  <th className="py-2 px-3">إلى</th>
                  <th className="py-2 px-3">السبب</th>
                  <th className="py-2 px-3">الحالة</th>
                  <th className="py-2 px-3">إجراءات</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={6} className="py-8 text-center text-muted-foreground">جارٍ التحميل...</td></tr>
                ) : rows.length === 0 ? (
                  <tr><td colSpan={6} className="py-8 text-center text-muted-foreground">لا توجد تحويلات</td></tr>
                ) : (
                  rows.map((r) => {
                    const m = statusMeta[r.status] || { label: r.status, variant: 'outline' as const };
                    return (
                      <tr key={r._id} className="border-b last:border-0 hover:bg-muted/40">
                        <td className="py-2 px-3">
                          <p className="font-medium">{r.patient?.name}</p>
                          <p className="font-mono text-xs text-muted-foreground">{r.patient?.mrn} · {r.admission?.admissionNumber}</p>
                        </td>
                        <td className="py-2 px-3">{r.fromWard?.name} / {r.fromBed?.bedNumber}</td>
                        <td className="py-2 px-3">{r.toWard?.name} / {r.toBed?.bedNumber}</td>
                        <td className="py-2 px-3 max-w-[220px] truncate">{r.reason}</td>
                        <td className="py-2 px-3"><Badge variant={m.variant}>{m.label}</Badge></td>
                        <td className="py-2 px-3"><RowActions>
                          {r.status === 'requested' && canApprove && (
                            <div className="flex gap-1.5">
                              <Button size="sm" variant="success" onClick={() => void approve(r)}>اعتماد</Button>
                              <Button size="sm" variant="outline" onClick={() => void cancel(r)}>إلغاء</Button>
                            </div>
                          )}
                          {r.status === 'approved' && canApprove && (
                            <Button size="sm" variant="default" onClick={() => void complete(r)}>تنفيذ</Button>
                          )}
                        </RowActions></td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
          <div className="mt-4"><Pagination {...pageState} onChange={(page) => setPageState((p) => ({ ...p, page }))} label="تحويل" /></div>
        </CardContent>
      </Card>

      <RequestTransferModal open={createOpen} onClose={() => setCreateOpen(false)} onDone={load} />
    </div>
  );
}

interface BedOption { id: string; bedNumber: string; bedType?: string; }
interface WardBoard { id: string; name: string; rooms: Array<{ id: string; roomNumber: string; beds: BedOption[] }>; }

function RequestTransferModal({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: () => void }) {
  const [admissions, setAdmissions] = useState<Array<{ _id: string; admissionNumber?: string; patient?: { name: string; mrn?: string }; bed?: { bedNumber: string }; ward?: { name: string } }>>([]);
  const [board, setBoard] = useState<WardBoard[]>([]);
  const [form, setForm] = useState({ admission: '', toBed: '', reason: '' });
  const [bedOption, setBedOption] = useState('');

  useEffect(() => {
    if (!open) return;
    setForm({ admission: '', toBed: '', reason: '' });
    setBedOption('');
    inpatientApi.admissions({ status: 'admitted', limit: 200 })
      .then((r) => setAdmissions(((r.data as { items?: typeof admissions }).items) || []))
      .catch(() => undefined);
    inpatientApi.availability()
      .then((r) => setBoard(r.data as WardBoard[]))
      .catch(() => undefined);
  }, [open]);

  const beds = bedOption
    ? (board.find((w) => w.id === bedOption)?.rooms.flatMap((r) => r.beds) || [])
    : board.flatMap((w) => w.rooms.flatMap((r) => r.beds));

  const submit = async () => {
    if (!form.admission) return toast.error('اختر حالة التنويم');
    if (!form.toBed) return toast.error('اختر السرير الهدف');
    if (form.reason.trim().length < 3) return toast.error('سبب التحويل مطلوب');
    try {
      await inpatientApi.requestTransfer({ admission: form.admission, toBed: form.toBed, reason: form.reason });
      toast.success('تم طلب التحويل');
      onClose();
      onDone();
    } catch (e) {
      const m = (e as { response?: { data?: { message?: string } } }).response?.data?.message;
      toast.error(m || 'تعذر طلب التحويل');
    }
  };

  return (
    <Modal isOpen={open} onClose={onClose} title="طلب تحويل سرير" size="md">
      <div className="space-y-3">
        <Select
          label="حالة التنويم *"
          value={form.admission}
          onChange={(e) => setForm((f) => ({ ...f, admission: e.target.value }))}
          options={admissions.map((a) => ({ value: a._id, label: `${a.patient?.name} (${a.bed?.bedNumber} / ${a.ward?.name})` }))}
        />
        <Select
          label="الجناح الهدف"
          value={bedOption}
          onChange={(e) => { setBedOption(e.target.value); setForm((f) => ({ ...f, toBed: '' })); }}
          options={[{ value: '', label: 'جميع الأجنحة' }, ...board.map((w) => ({ value: w.id, label: w.name }))]}
        />
        <Select
          label="السرير الهدف *"
          value={form.toBed}
          onChange={(e) => setForm((f) => ({ ...f, toBed: e.target.value }))}
          options={beds.map((b) => ({ value: b.id, label: `${b.bedNumber}${b.bedType ? ` (${b.bedType})` : ''}` }))}
        />
        <Input label="سبب التحويل *" value={form.reason} onChange={(e) => setForm((f) => ({ ...f, reason: e.target.value }))} />
        <div className="flex justify-end gap-2 mt-4">
          <Button variant="outline" onClick={onClose}>إلغاء</Button>
          <Button onClick={() => void submit()}>إرسال</Button>
        </div>
      </div>
    </Modal>
  );
}
