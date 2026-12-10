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
import { procurementApi } from '@/lib/api';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';
import { useAppSelector } from '@/hooks/redux';
import toast from 'react-hot-toast';
import { PackageCheck, PlusCircle, Search, Send, XCircle, Trash2 } from 'lucide-react';

interface GRNLineRow { quantityReceived?: number; quantityAccepted?: number; quantityRejected?: number; unitCost?: number }

interface GRNRow {
  _id: string;
  receiptNumber: string;
  purchaseOrder?: { poNumber?: string; orderNumber?: string; _id?: string };
  /* The receipt document stores neither a receipt date nor a received value:
     the date is when it was posted or created, and the value is the accepted
     quantity times the unit cost on each line. */
  receiptDate?: string;
  createdAt?: string;
  postedAt?: string;
  status: string;
  receivedValue?: number;
  lines?: GRNLineRow[];
}

const receiptDateOf = (row: GRNRow): string | undefined => row.receiptDate || row.postedAt || row.createdAt;
const receivedValueOf = (row: GRNRow): number => {
  if (typeof row.receivedValue === 'number') return row.receivedValue;
  return (row.lines || []).reduce((sum, l) => {
    const accepted = Number(l.quantityAccepted ?? ((l.quantityReceived || 0) - (l.quantityRejected || 0)));
    return sum + accepted * Number(l.unitCost || 0);
  }, 0);
};

interface POOption { _id: string; poNumber?: string; orderNumber?: string; supplier?: { name?: string }; }

/* A purchase order stores its lines as `items`; the receipt API identifies a
   line by its position in that array, so the screen carries the index and the
   ordered quantity with each line. */
interface POLine { item?: { _id?: string; name?: string } | string; orderedQuantity?: number; receivedQuantity?: number; remainingQuantity?: number; unitCost?: number; description?: string; skuSnapshot?: string }

interface GRNLine {
  poLineId: string;
  label: string;
  batchNumber: string;
  expiryDate: string;
  qtyReceived: string;
  qtyAccepted: string;
  qtyRejected: string;
  unitCost: string;
}

const statusLabels: Record<string, string> = {
  draft: 'مسودة', received: 'مستلم', posted: 'محسوب', cancelled: 'ملغى',
};

const statusVariant: Record<string, string> = {
  draft: 'outline', received: 'secondary', posted: 'default', cancelled: 'destructive',
};

const emptyLine: GRNLine = { poLineId: '', label: '', batchNumber: '', expiryDate: '', qtyReceived: '', qtyAccepted: '', qtyRejected: '', unitCost: '' };

export default function GoodsReceiptManager() {
  const user = useAppSelector((s) => s.auth.user);
  const canReceive = hasPermission(user?.permissions, PERMISSIONS.PROCUREMENT_RECEIVE);
  const canCancel = hasPermission(user?.permissions, PERMISSIONS.PROCUREMENT_CANCEL);

  const [rows, setRows] = useState<GRNRow[]>([]);
  const [pageState, setPageState] = useState<PaginationState>({ page: 1, pages: 1, total: 0 });
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  const [formOpen, setFormOpen] = useState(false);
  const [pos, setPos] = useState<POOption[]>([]);
  const [selectedPO, setSelectedPO] = useState('');
  const [lines, setLines] = useState<GRNLine[]>([{ ...emptyLine }]);
  const [poLoading, setPoLoading] = useState(false);

  /* Selecting an order fills one receipt line per order line, so the receipt is
     always tied to real order lines (the API rejects a line without one). */
  const selectPO = async (poId: string) => {
    setSelectedPO(poId);
    if (!poId) { setLines([{ ...emptyLine }]); return; }
    setPoLoading(true);
    try {
      const res = await procurementApi.getPO(poId);
      const po = ((res.data as { order?: { items?: POLine[] } }).order
        || (res.data as { purchaseOrder?: { items?: POLine[] } }).purchaseOrder
        || (res.data as { data?: { items?: POLine[] } }).data) as { items?: POLine[] } | undefined;
      const items = po?.items || [];
      setLines(items.length ? items.map((it, idx) => {
        /* The order line is not populated here, so name it by its snapshot and
           take what is still outstanding on it. */
        const ordered = Number(it.orderedQuantity ?? 0);
        const received = Number(it.receivedQuantity ?? 0);
        /* remainingQuantity is stored as 0 on a fresh line, so derive the
           outstanding quantity from ordered minus received. */
        const remaining = Math.max(ordered - received, 0);
        const name = (typeof it.item === 'object' ? it.item?.name : undefined) || it.description || it.skuSnapshot;
        return {
          ...emptyLine,
          poLineId: String(idx),
          label: `${name || it.description || 'صنف'} (${remaining})`,
          qtyReceived: remaining ? String(remaining) : '',
          qtyAccepted: remaining ? String(remaining) : '',
          unitCost: it.unitCost != null ? String(it.unitCost) : '',
        };
      }) : [{ ...emptyLine }]);
    } catch {
      toast.error('تعذر تحميل بنود أمر الشراء');
      setLines([{ ...emptyLine }]);
    } finally {
      setPoLoading(false);
    }
  };

  const [cancelTarget, setCancelTarget] = useState<GRNRow | null>(null);
  const [cancelReason, setCancelReason] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await procurementApi.listGRNs({ search: search || undefined, page: pageState.page, limit: 10 });
      /* The list endpoint answers { data: [...], pagination }. */
      const d = res.data as { receipts?: GRNRow[]; data?: GRNRow[]; pagination?: PaginationState };
      setRows(d.receipts || d.data || []);
      if (d.pagination) setPageState(d.pagination);
    } catch {
      toast.error('تعذر تحميل سندات الاستلام');
    } finally {
      setLoading(false);
    }
  }, [search, pageState.page]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    procurementApi.listPOs({ status: 'issued', limit: 200 })
      .then((r) => {
        /* Same shape: { data: [...] }. Reading only `orders` left the dropdown
           empty, so no receipt could be created from this screen at all. */
        const d = r.data as { orders?: POOption[]; data?: POOption[] };
        setPos(d.orders || d.data || []);
      })
      .catch(() => undefined);
  }, []);

  const updateLine = (i: number, field: keyof GRNLine, val: string) => {
    setLines((prev) => prev.map((l, idx) => (idx === i ? { ...l, [field]: val } : l)));
  };
  const addLine = () => setLines((prev) => [...prev, { ...emptyLine }]);
  const removeLine = (i: number) => setLines((prev) => prev.filter((_, idx) => idx !== i));

  const submitGRN = async () => {
    if (!selectedPO) return toast.error('اختر أمر الشراء');
    const valid = lines.filter((l) => l.batchNumber.trim() && l.qtyReceived && l.poLineId !== '');
    if (valid.length === 0) return toast.error('أضف صنفاً واحداً على الأقل');
    try {
      await procurementApi.createGRN({
        poId: selectedPO,
        lines: valid.map((l) => ({
          poLineId: l.poLineId,
          batchNumber: l.batchNumber,
          expiryDate: l.expiryDate || undefined,
          quantityReceived: Number(l.qtyReceived),
          quantityAccepted: Number(l.qtyAccepted) || Number(l.qtyReceived),
          quantityRejected: Number(l.qtyRejected) || 0,
          unitCost: Number(l.unitCost) || 0,
        })),
      });
      toast.success('تم إنشاء سند الاستلام');
      setFormOpen(false);
      setSelectedPO('');
      setLines([{ ...emptyLine }]);
      void load();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(msg || 'فشل إنشاء سند الاستلام');
    }
  };

  const postGRN = async (grn: GRNRow) => {
    try {
      await procurementApi.postGRN(grn._id);
      toast.success('تم حساب سند الاستلام');
      void load();
    } catch {
      toast.error('تعذر حساب سند الاستلام');
    }
  };

  const cancelGRN = async () => {
    if (!cancelTarget || !cancelReason.trim()) return toast.error('أدخل سبب الإلغاء');
    try {
      await procurementApi.cancelGRN(cancelTarget._id, cancelReason.trim());
      toast.success('تم إلغاء سند الاستلام');
      setCancelTarget(null);
      setCancelReason('');
      void load();
    } catch {
      toast.error('تعذر إلغاء سند الاستلام');
    }
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <CardTitle className="flex items-center gap-2 text-lg"><PackageCheck className="h-5 w-5 text-primary" /> سندات استلام البضاعة</CardTitle>
          {canReceive && (
            <Button onClick={() => setFormOpen(true)} size="sm"><PlusCircle className="h-4 w-4 ml-1" /> سند استلام جديد</Button>
          )}
        </CardHeader>
        <CardContent>
          <div className="flex flex-col sm:flex-row gap-3 mb-4">
            <div className="relative flex-1">
              <Search className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input placeholder="بحث برقم السند أو أمر الشراء..." value={search} onChange={(e) => { setSearch(e.target.value); setPageState((p) => ({ ...p, page: 1 })); }} className="pr-9" />
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-right text-muted-foreground border-b">
                  <th className="py-2 px-3">رقم السند</th>
                  <th className="py-2 px-3">أمر الشراء</th>
                  <th className="py-2 px-3">التاريخ</th>
                  <th className="py-2 px-3">القيمة المستلمة</th>
                  <th className="py-2 px-3">الحالة</th>
                  <th className="py-2 px-3">إجراءات</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={6} className="py-8 text-center text-muted-foreground">جارٍ التحميل...</td></tr>
                ) : rows.length === 0 ? (
                  <tr><td colSpan={6} className="py-8 text-center text-muted-foreground">لا توجد سندات استلام</td></tr>
                ) : rows.map((row) => (
                  <tr key={row._id} className="border-b last:border-0 hover:bg-muted/40">
                    <td className="py-2 px-3 font-mono text-xs">{row.receiptNumber}</td>
                    <td className="py-2 px-3 font-mono text-xs">{row.purchaseOrder?.poNumber || row.purchaseOrder?.orderNumber || '-'}</td>
                    <td className="py-2 px-3 text-xs">{receiptDateOf(row) ? new Date(receiptDateOf(row) as string).toLocaleDateString(DATE_LOCALE) : '-'}</td>
                    <td className="py-2 px-3">{receivedValueOf(row).toLocaleString(NUMBER_LOCALE)}</td>
                    <td className="py-2 px-3"><Badge variant={statusVariant[row.status] as 'default' | 'destructive' | 'secondary'}>{statusLabels[row.status] || row.status}</Badge></td>
                    <td className="py-2 px-3"><RowActions>
                        {(row.status === 'received' || row.status === 'draft') && canReceive && (
                          <Button variant="default" size="sm" onClick={() => void postGRN(row)}><Send className="h-3.5 w-3.5 ml-1" /> حساب</Button>
                        )}
                        {(row.status === 'received' || row.status === 'draft') && canCancel && (
                          <Button variant="destructive" size="sm" onClick={() => setCancelTarget(row)}><XCircle className="h-3.5 w-3.5 ml-1" /> إلغاء</Button>
                        )}
                      </RowActions>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination {...pageState} onChange={(page) => setPageState((p) => ({ ...p, page }))} />
        </CardContent>
      </Card>

      {/* Create GRN */}
      <Modal isOpen={formOpen} onClose={() => setFormOpen(false)} title="سند استلام بضاعة جديد">
        <div className="space-y-3 max-h-[60vh] overflow-y-auto">
          <Select label="أمر الشراء *" value={selectedPO} onChange={(e) => void selectPO(e.target.value)} options={[{ value: '', label: '— اختر أمر الشراء —' }, ...pos.map((p) => ({ value: p._id, label: `${p.poNumber || p.orderNumber || ''} - ${p.supplier?.name || ''}` }))]} />
          <div className="border-t pt-3 space-y-2">
            <p className="text-sm font-medium">عناصر الاستلام</p>
            {poLoading && <p className="text-xs text-muted-foreground">جارٍ تحميل بنود أمر الشراء...</p>}
            {lines.map((line, i) => (
              <div key={i} className="space-y-2 border-b pb-2 last:border-0">
                <p className="text-xs text-muted-foreground">{line.label || 'بند'}</p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <Input label="رقم الدفعة *" value={line.batchNumber} onChange={(e) => updateLine(i, 'batchNumber', e.target.value)} />
                <Input label="تاريخ الانتهاء" type="date" value={line.expiryDate} onChange={(e) => updateLine(i, 'expiryDate', e.target.value)} />
                <Input label="الكمية المستلمة *" type="number" value={line.qtyReceived} onChange={(e) => updateLine(i, 'qtyReceived', e.target.value)} />
                <Input label="الكمية المقبولة" type="number" value={line.qtyAccepted} onChange={(e) => updateLine(i, 'qtyAccepted', e.target.value)} />
                <Input label="الكمية المرفوضة" type="number" value={line.qtyRejected} onChange={(e) => updateLine(i, 'qtyRejected', e.target.value)} />
                <div className="flex items-end gap-1">
                  <Input className="flex-1" label="تكلفة الوحدة" type="number" value={line.unitCost} onChange={(e) => updateLine(i, 'unitCost', e.target.value)} />
                  {lines.length > 1 && <Button variant="ghost" size="sm" className="text-destructive" onClick={() => removeLine(i)}><Trash2 className="h-4 w-4" /></Button>}
                </div>
                </div>
              </div>
            ))}
            <Button variant="outline" size="sm" onClick={addLine}><PlusCircle className="h-4 w-4 ml-1" /> إضافة صنف</Button>
          </div>
        </div>
        <div className="flex justify-end gap-2 mt-4">
          <Button variant="outline" onClick={() => setFormOpen(false)}>إلغاء</Button>
          <Button onClick={() => void submitGRN()}>إنشاء سند الاستلام</Button>
        </div>
      </Modal>

      {/* Cancel Modal */}
      <Modal isOpen={!!cancelTarget} onClose={() => setCancelTarget(null)} title="إلغاء سند الاستلام">
        <Input label="سبب الإلغاء *" value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} />
        <div className="flex justify-end gap-2 mt-4">
          <Button variant="outline" onClick={() => setCancelTarget(null)}>إلغاء</Button>
          <Button variant="destructive" onClick={() => void cancelGRN()}>تأكيد الإلغاء</Button>
        </div>
      </Modal>
    </div>
  );
}
