'use client';
import RowActions from '@/components/shared/RowActions';

import { useCallback, useEffect, useMemo, useState } from 'react';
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
import { useDebouncedValue } from '@/lib/useDebouncedValue';
import toast from 'react-hot-toast';
import { ClipboardList, Pill, Search, ShieldAlert } from 'lucide-react';

/* Pharmacy dispensing queue.

   The queue lists prescriptions that are issued or partially dispensed. A
   pharmacist opens one, chooses how much of each line to hand over, and the
   backend decrements the prescription and the pharmacy stock atomically. */

interface PrescriptionItem {
  _id: string;
  medication: string;
  dosage?: string;
  frequency?: string;
  duration?: string;
  instructions?: string;
  quantity: number;
  remainingQuantity: number;
}

interface QueueRow {
  _id: string;
  prescriptionNumber?: string;
  status: string;
  issuedAt?: string;
  createdAt?: string;
  patient?: { mrn?: string; user?: { name?: string; phone?: string } };
  doctor?: { user?: { name?: string } };
  items?: PrescriptionItem[];
  dispensedTotal?: number;
  prescribedTotal?: number;
}

const STATUS_LABEL: Record<string, string> = {
  draft: 'مسودة',
  issued: 'بانتظار الصرف',
  partially_dispensed: 'صرف جزئي',
  dispensed: 'تم الصرف',
  cancelled: 'ملغاة',
};

const STATUS_VARIANT: Record<string, 'default' | 'success' | 'warning' | 'destructive' | 'outline' | 'info'> = {
  draft: 'outline',
  issued: 'warning',
  partially_dispensed: 'info',
  dispensed: 'success',
  cancelled: 'destructive',
};

const STATUS_OPTIONS = [
  { value: 'actionable', label: 'بانتظار الصرف فقط' },
  { value: 'issued', label: 'بانتظار الصرف' },
  { value: 'partially_dispensed', label: 'صرف جزئي' },
  { value: 'dispensed', label: 'تم الصرف' },
  { value: 'cancelled', label: 'ملغاة' },
];

function remainingOf(item: PrescriptionItem): number {
  return typeof item.remainingQuantity === 'number' ? item.remainingQuantity : item.quantity;
}

export default function DispensingQueue() {
  const user = useAppSelector((s) => s.auth.user);
  const canDispense = hasPermission(user?.permissions, PERMISSIONS.PHARMACY_DISPENSE);

  const [rows, setRows] = useState<QueueRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState('actionable');
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search, 350);
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ page: 1, pages: 1, total: 0 });

  const [active, setActive] = useState<QueueRow | null>(null);
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(
    async (pageNum = 1) => {
      setLoading(true);
      try {
        const params: Record<string, string | number> = { page: pageNum, limit: 20 };
        if (status !== 'actionable') params.status = status;
        if (debouncedSearch.trim()) params.q = debouncedSearch.trim();
        const res = await pharmacyApi.queue(params);
        setRows(res.data.prescriptions || []);
        setPagination(res.data.pagination || { page: 1, pages: 1, total: 0 });
      } catch {
        toast.error('تعذر تحميل طابور الصرف');
      } finally {
        setLoading(false);
      }
    },
    [status, debouncedSearch]
  );

  useEffect(() => {
    setPage(1);
    load(1);
  }, [load]);

  const openDispense = (row: QueueRow) => {
    const initial: Record<string, number> = {};
    (row.items || []).forEach((item) => {
      const remaining = remainingOf(item);
      if (remaining > 0) initial[item._id] = remaining;
    });
    setQuantities(initial);
    setNotes('');
    setActive(row);
  };

  const lines = useMemo(() => {
    return Object.entries(quantities)
      .map(([itemId, quantity]) => ({ itemId, quantity: Number(quantity) || 0 }))
      .filter((line) => line.quantity > 0);
  }, [quantities]);

  const submit = async () => {
    if (!active) return;
    if (lines.length === 0) {
      toast.error('حدد كمية لواحد صنف على الأقل');
      return;
    }
    setSubmitting(true);
    try {
      const idempotencyKey =
        typeof crypto !== 'undefined' && 'randomUUID' in crypto
          ? crypto.randomUUID()
          : `disp-${active._id}-${Date.now()}`;
      await pharmacyApi.dispense(active._id, {
        lines,
        idempotencyKey,
        ...(notes.trim() ? { notes: notes.trim() } : {}),
      });
      toast.success('تم تسجيل الصرف');
      setActive(null);
      load(page);
    } catch {
      /* the axios interceptor already surfaced the API message */
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <CardTitle className="flex items-center gap-2 text-lg">
            <ClipboardList className="h-5 w-5 text-primary" /> طابور الصرف
          </CardTitle>
          <Badge variant="secondary">{pagination.total}</Badge>
        </CardHeader>
        <CardContent>
          <div className="flex flex-col sm:flex-row gap-3 mb-4">
            <div className="relative flex-1">
              <Search className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="ابحث برقم الوصفة أو رقم الملف الطبي..."
                className="pr-10"
              />
            </div>
            <div className="sm:w-56">
              <Select
                options={STATUS_OPTIONS}
                value={status}
                onChange={(e) => setStatus(e.target.value)}
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-right text-muted-foreground border-b">
                  <th className="py-2 px-3">رقم الوصفة</th>
                  <th className="py-2 px-3">المريض</th>
                  <th className="py-2 px-3">الطبيب</th>
                  <th className="py-2 px-3">الأصناف</th>
                  <th className="py-2 px-3">الحالة</th>
                  <th className="py-2 px-3">إجراء</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-muted-foreground">
                      جارٍ التحميل...
                    </td>
                  </tr>
                ) : rows.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-muted-foreground">
                      لا توجد وصفات في الطابور
                    </td>
                  </tr>
                ) : (
                  rows.map((row) => {
                    const actionable = row.status === 'issued' || row.status === 'partially_dispensed';
                    return (
                      <tr key={row._id} className="border-b last:border-0 hover:bg-muted/40">
                        <td className="py-3 px-3 font-mono text-xs">
                          {row.prescriptionNumber || '—'}
                        </td>
                        <td className="py-3 px-3">
                          <div className="font-medium">{row.patient?.user?.name || '—'}</div>
                          <div className="text-xs text-muted-foreground">{row.patient?.mrn || ''}</div>
                        </td>
                        <td className="py-3 px-3">{row.doctor?.user?.name || '—'}</td>
                        <td className="py-3 px-3">
                          {row.prescribedTotal ?? 0} وحدة /{' '}
                          <span className="text-muted-foreground">{row.items?.length || 0} صنف</span>
                        </td>
                        <td className="py-3 px-3">
                          <Badge variant={STATUS_VARIANT[row.status] || 'outline'}>
                            {STATUS_LABEL[row.status] || row.status}
                          </Badge>
                        </td>
                        <td className="py-3 px-3"><RowActions>
                          {actionable && canDispense ? (
                            <Button size="sm" onClick={() => openDispense(row)}>
                              <Pill className="h-4 w-4 ml-1" /> صرف
                            </Button>
                          ) : (
                            <Button size="sm" variant="ghost" onClick={() => openDispense(row)}>
                              عرض
                            </Button>
                          )}
                        </RowActions></td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <Pagination
            page={pagination.page}
            pages={pagination.pages}
            total={pagination.total}
            label="وصفة"
            onChange={(p) => {
              setPage(p);
              load(p);
            }}
          />
        </CardContent>
      </Card>

      <Modal
        isOpen={!!active}
        onClose={() => setActive(null)}
        title={active ? `صرف الوصفة ${active.prescriptionNumber || ''}` : 'صرف'}
        size="full"
      >
        {active && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
              <div>
                <p className="text-muted-foreground">المريض</p>
                <p className="font-medium">{active.patient?.user?.name || '—'}</p>
              </div>
              <div>
                <p className="text-muted-foreground">الملف الطبي</p>
                <p className="font-medium">{active.patient?.mrn || '—'}</p>
              </div>
              <div>
                <p className="text-muted-foreground">الطبيب</p>
                <p className="font-medium">{active.doctor?.user?.name || '—'}</p>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-right text-muted-foreground border-b">
                    <th className="py-2 px-3">الدواء</th>
                    <th className="py-2 px-3">الجرعة</th>
                    <th className="py-2 px-3">المطلوب</th>
                    <th className="py-2 px-3">المتبقي</th>
                    <th className="py-2 px-3 w-32">كمية الصرف</th>
                  </tr>
                </thead>
                <tbody>
                  {(active.items || []).map((item) => {
                    const remaining = remainingOf(item);
                    return (
                      <tr key={item._id} className="border-b last:border-0">
                        <td className="py-2 px-3">
                          <div className="font-medium">{item.medication}</div>
                          {item.instructions && (
                            <div className="text-xs text-muted-foreground">{item.instructions}</div>
                          )}
                        </td>
                        <td className="py-2 px-3">
                          {[item.dosage, item.frequency, item.duration].filter(Boolean).join(' — ') || '—'}
                        </td>
                        <td className="py-2 px-3">{item.quantity}</td>
                        <td className="py-2 px-3">
                          {remaining > 0 ? remaining : <span className="text-muted-foreground">مكتمل</span>}
                        </td>
                        <td className="py-2 px-3">
                          <Input
                            type="number"
                            min={0}
                            max={remaining}
                            disabled={remaining <= 0 || !canDispense}
                            value={quantities[item._id] ?? 0}
                            onChange={(e) =>
                              setQuantities((prev) => ({
                                ...prev,
                                [item._id]: Math.max(0, Math.min(remaining, Number(e.target.value) || 0)),
                              }))
                            }
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {canDispense ? (
              <>
                <div>
                  <label className="block text-sm font-medium mb-1.5">ملاحظات (اختياري)</label>
                  <Input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="ملاحظة تُحفظ مع عملية الصرف" />
                </div>
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <ShieldAlert className="h-4 w-4" />
                  الصرف يخصم من مخزون الصيدلية تلقائيًا، والتكرار الآمن محمي بمفتاح طلب.
                </div>
                <div className="flex justify-end gap-2">
                  <Button variant="outline" onClick={() => setActive(null)} disabled={submitting}>
                    إلغاء
                  </Button>
                  <Button onClick={submit} disabled={submitting || lines.length === 0}>
                    {submitting ? 'جارٍ الصرف...' : 'تأكيد الصرف'}
                  </Button>
                </div>
              </>
            ) : (
              <p className="text-sm text-muted-foreground">
                ليس لديك صلاحية الصرف — العرض فقط.
              </p>
            )}
          </div>
        )}
      </Modal>
    </>
  );
}
