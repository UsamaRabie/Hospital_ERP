'use client';
import RowActions from '@/components/shared/RowActions';
import { NUMBER_LOCALE } from '@/lib/format';

import { useCallback, useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Modal } from '@/components/ui/modal';
import Pagination from '@/components/shared/Pagination';
import { pharmacyApi } from '@/lib/api';
import { useAppSelector } from '@/hooks/redux';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';
import toast from 'react-hot-toast';
import { History, Undo2 } from 'lucide-react';

/* Dispensing history — what was handed over, by whom, and the reversal path.
   Cancelling a dispensing restores the prescription quantities and the stock
   on the backend, so the screen only asks for a reason. */

interface DispensingItem {
  medication?: string;
  snapshot?: { medication?: string };
  prescribedQuantity: number;
  dispensedQuantity: number;
  remainingAfter: number;
}

interface DispensingRow {
  _id: string;
  status: string;
  createdAt?: string;
  completedAt?: string;
  notes?: string;
  cancelReason?: string;
  dispensedBy?: { name?: string };
  items?: DispensingItem[];
  prescriptionId?: { prescriptionNumber?: string; patient?: { user?: { name?: string } } };
}

const STATUS_OPTIONS = [
  { value: '', label: 'كل العمليات' },
  { value: 'completed', label: 'مكتملة' },
  { value: 'cancelled', label: 'ملغاة' },
];

function itemName(item: DispensingItem): string {
  return item.snapshot?.medication || item.medication || 'صنف';
}

export default function DispensingHistory() {
  const user = useAppSelector((s) => s.auth.user);
  const canCancel = hasPermission(user?.permissions, PERMISSIONS.PHARMACY_CANCEL_DISPENSE);

  const [rows, setRows] = useState<DispensingRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ page: 1, pages: 1, total: 0 });

  const [cancelTarget, setCancelTarget] = useState<DispensingRow | null>(null);
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(
    async (pageNum = 1) => {
      setLoading(true);
      try {
        const params: Record<string, string | number> = { page: pageNum, limit: 20 };
        if (status) params.status = status;
        const res = await pharmacyApi.dispensing(params);
        setRows(res.data.dispensings || []);
        setPagination(res.data.pagination || { page: 1, pages: 1, total: 0 });
      } catch {
        toast.error('تعذر تحميل سجل الصرف');
      } finally {
        setLoading(false);
      }
    },
    [status]
  );

  useEffect(() => {
    setPage(1);
    load(1);
  }, [load]);

  const submitCancel = async () => {
    if (!cancelTarget) return;
    setSubmitting(true);
    try {
      await pharmacyApi.cancelDispensing(cancelTarget._id, reason.trim() || undefined);
      toast.success('تم إلغاء عملية الصرف وإرجاع الكميات');
      setCancelTarget(null);
      setReason('');
      load(page);
    } catch {
      /* handled by the interceptor */
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <CardTitle className="flex items-center gap-2 text-lg">
            <History className="h-5 w-5 text-primary" /> سجل الصرف
          </CardTitle>
          <Badge variant="secondary">{pagination.total}</Badge>
        </CardHeader>
        <CardContent>
          <div className="sm:w-56 mb-4">
            <Select options={STATUS_OPTIONS} value={status} onChange={(e) => setStatus(e.target.value)} />
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-right text-muted-foreground border-b">
                  <th className="py-2 px-3">التاريخ</th>
                  <th className="py-2 px-3">الوصفة</th>
                  <th className="py-2 px-3">المريض</th>
                  <th className="py-2 px-3">الأصناف المصروفة</th>
                  <th className="py-2 px-3">الصيدلي</th>
                  <th className="py-2 px-3">الحالة</th>
                  <th className="py-2 px-3">إجراء</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-muted-foreground">
                      جارٍ التحميل...
                    </td>
                  </tr>
                ) : rows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-muted-foreground">
                      لا توجد عمليات صرف مسجلة
                    </td>
                  </tr>
                ) : (
                  rows.map((row) => (
                    <tr key={row._id} className="border-b last:border-0 hover:bg-muted/40 align-top">
                      <td className="py-3 px-3 text-xs text-muted-foreground">
                        {new Date(row.completedAt || row.createdAt || Date.now()).toLocaleString(NUMBER_LOCALE)}
                      </td>
                      <td className="py-3 px-3 font-mono text-xs">
                        {row.prescriptionId?.prescriptionNumber || '—'}
                      </td>
                      <td className="py-3 px-3">{row.prescriptionId?.patient?.user?.name || '—'}</td>
                      <td className="py-3 px-3">
                        <ul className="space-y-0.5">
                          {(row.items || []).map((item, idx) => (
                            <li key={idx}>
                              {itemName(item)} — {item.dispensedQuantity} من {item.prescribedQuantity}
                            </li>
                          ))}
                        </ul>
                      </td>
                      <td className="py-3 px-3">{row.dispensedBy?.name || '—'}</td>
                      <td className="py-3 px-3">
                        <Badge variant={row.status === 'cancelled' ? 'destructive' : 'success'}>
                          {row.status === 'cancelled' ? 'ملغاة' : 'مكتملة'}
                        </Badge>
                        {row.status === 'cancelled' && row.cancelReason && (
                          <p className="text-xs text-muted-foreground mt-1">{row.cancelReason}</p>
                        )}
                      </td>
                      <td className="py-3 px-3"><RowActions>
                        {row.status === 'completed' && canCancel && (
                          <Button size="sm" variant="outline" onClick={() => setCancelTarget(row)}>
                            <Undo2 className="h-4 w-4 ml-1" /> إلغاء
                          </Button>
                        )}
                      </RowActions></td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <Pagination
            page={pagination.page}
            pages={pagination.pages}
            total={pagination.total}
            label="عملية صرف"
            onChange={(p) => {
              setPage(p);
              load(p);
            }}
          />
        </CardContent>
      </Card>

      <Modal
        isOpen={!!cancelTarget}
        onClose={() => setCancelTarget(null)}
        title="إلغاء عملية صرف"
        size="md"
      >
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            إلغاء الصرف يرجّع الكميات إلى الوصفة وإلى مخزون الصيدلية. اكتب السبب ليتسجل في سجل التدقيق.
          </p>
          <div>
            <label className="block text-sm font-medium mb-1.5">سبب الإلغاء</label>
            <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="مثال: خطأ في الصنف" />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setCancelTarget(null)} disabled={submitting}>
              رجوع
            </Button>
            <Button variant="destructive" onClick={submitCancel} disabled={submitting}>
              {submitting ? 'جارٍ الإلغاء...' : 'تأكيد الإلغاء'}
            </Button>
          </div>
        </div>
      </Modal>
    </>
  );
}
