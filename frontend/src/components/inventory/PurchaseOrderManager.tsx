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
import { round2HalfUp } from '@/lib/money';
import { ShoppingCart, PlusCircle, Search, Send, XCircle, CheckCircle, Trash2 } from 'lucide-react';

interface PORow {
  _id: string;
  orderNumber: string;
  date: string;
  supplier?: { name?: string; _id?: string };
  status: string;
  grandTotal: number;
  subtotal?: number;
  gstTotal?: number;
}

interface SupplierOption { _id: string; name: string; }

interface POItem {
  itemName: string;
  quantity: string;
  unitCost: string;
  gstPercent: string;
}

const statusLabels: Record<string, string> = {
  draft: 'مسودة', issued: 'صادرة', partially_received: 'استلام جزئي', closed: 'مغلقة', cancelled: 'ملغاة',
};

const statusVariant: Record<string, string> = {
  draft: 'secondary', issued: 'default', partially_received: 'secondary', closed: 'default', cancelled: 'destructive',
};

export default function PurchaseOrderManager() {
  const user = useAppSelector((s) => s.auth.user);
  const canCreate = hasPermission(user?.permissions, PERMISSIONS.PROCUREMENT_CREATE_PO);
  const canApprove = hasPermission(user?.permissions, PERMISSIONS.PROCUREMENT_APPROVE_PO);
  const canCancel = hasPermission(user?.permissions, PERMISSIONS.PROCUREMENT_CANCEL);

  const [rows, setRows] = useState<PORow[]>([]);
  const [pageState, setPageState] = useState<PaginationState>({ page: 1, pages: 1, total: 0 });
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);

  const [formOpen, setFormOpen] = useState(false);
  const [suppliers, setSuppliers] = useState<SupplierOption[]>([]);
  const [selectedSupplier, setSelectedSupplier] = useState('');
  const [expectedDate, setExpectedDate] = useState('');
  const [items, setItems] = useState<POItem[]>([{ itemName: '', quantity: '', unitCost: '', gstPercent: '0' }]);

  const [cancelTarget, setCancelTarget] = useState<PORow | null>(null);
  const [cancelReason, setCancelReason] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await procurementApi.listPOs({ search: search || undefined, status: statusFilter || undefined, page: pageState.page, limit: 10 });
      const d = res.data as { orders?: PORow[]; pagination?: PaginationState };
      setRows(d.orders || []);
      if (d.pagination) setPageState(d.pagination);
    } catch {
      toast.error('تعذر تحميل أوامر الشراء');
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, pageState.page]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    procurementApi.listSuppliers({ limit: 200 })
      .then((r) => setSuppliers(((r.data as { suppliers?: SupplierOption[] }).suppliers) || []))
      .catch(() => undefined);
  }, []);

  const updateItem = (i: number, field: keyof POItem, val: string) => {
    setItems((prev) => prev.map((it, idx) => (idx === i ? { ...it, [field]: val } : it)));
  };
  const addItem = () => setItems((prev) => [...prev, { itemName: '', quantity: '', unitCost: '', gstPercent: '0' }]);
  const removeItem = (i: number) => setItems((prev) => prev.filter((_, idx) => idx !== i));

  const calcTotals = () => {
    let subtotal = 0;
    let gstTotal = 0;
    items.forEach((it) => {
      const qty = Number(it.quantity) || 0;
      const cost = Number(it.unitCost) || 0;
      const gst = Number(it.gstPercent) || 0;
      const line = qty * cost;
      subtotal += line;
      gstTotal += line * gst / 100;
    });
    /* preview only: procurementService recomputes and stores these */
    return {
      subtotal: round2HalfUp(subtotal),
      gstTotal: round2HalfUp(gstTotal),
      grandTotal: round2HalfUp(subtotal + gstTotal),
    };
  };
  const totals = calcTotals();

  const submitPO = async () => {
    if (!selectedSupplier) return toast.error('اختر المورد');
    const valid = items.filter((it) => it.itemName.trim() && it.quantity);
    if (valid.length === 0) return toast.error('أضف صنفاً واحداً على الأقل');
    try {
      await procurementApi.createPO({
        supplier: selectedSupplier,
        expectedDeliveryDate: expectedDate || undefined,
        items: valid.map((it) => ({ itemName: it.itemName, quantity: Number(it.quantity), unitCost: Number(it.unitCost) || 0, gstPercent: Number(it.gstPercent) || 0 })),
      });
      toast.success('تم إنشاء أمر الشراء');
      setFormOpen(false);
      setSelectedSupplier('');
      setExpectedDate('');
      setItems([{ itemName: '', quantity: '', unitCost: '', gstPercent: '0' }]);
      void load();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(msg || 'فشل إنشاء أمر الشراء');
    }
  };

  const issuePO = async (po: PORow) => {
    try {
      await procurementApi.issuePO(po._id);
      toast.success('تم إصدار أمر الشراء');
      void load();
    } catch {
      toast.error('تعذر إصدار أمر الشراء');
    }
  };

  const closePO = async (po: PORow) => {
    try {
      await procurementApi.closePO(po._id);
      toast.success('تم إغلاق أمر الشراء');
      void load();
    } catch {
      toast.error('تعذر إغلاق أمر الشراء');
    }
  };

  const cancel = async () => {
    if (!cancelTarget || !cancelReason.trim()) return toast.error('أدخل سبب الإلغاء');
    try {
      await procurementApi.cancelPO(cancelTarget._id, cancelReason.trim());
      toast.success('تم إلغاء أمر الشراء');
      setCancelTarget(null);
      setCancelReason('');
      void load();
    } catch {
      toast.error('تعذر إلغاء أمر الشراء');
    }
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <CardTitle className="flex items-center gap-2 text-lg"><ShoppingCart className="h-5 w-5 text-primary" /> أوامر الشراء</CardTitle>
          {canCreate && (
            <Button onClick={() => setFormOpen(true)} size="sm"><PlusCircle className="h-4 w-4 ml-1" /> أمر شراء جديد</Button>
          )}
        </CardHeader>
        <CardContent>
          <div className="flex flex-col sm:flex-row gap-3 mb-4">
            <div className="relative flex-1">
              <Search className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input placeholder="بحث برقم أمر الشراء..." value={search} onChange={(e) => { setSearch(e.target.value); setPageState((p) => ({ ...p, page: 1 })); }} className="pr-9" />
            </div>
            <Select className="sm:w-48" value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPageState((p) => ({ ...p, page: 1 })); }} options={[{ value: '', label: 'كل الحالات' }, { value: 'draft', label: 'مسودة' }, { value: 'issued', label: 'صادرة' }, { value: 'partially_received', label: 'استلام جزئي' }, { value: 'closed', label: 'مغلقة' }, { value: 'cancelled', label: 'ملغاة' }]} />
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-right text-muted-foreground border-b">
                  <th className="py-2 px-3">رقم الأمر</th>
                  <th className="py-2 px-3">التاريخ</th>
                  <th className="py-2 px-3">المورد</th>
                  <th className="py-2 px-3">المبلغ الإجمالي</th>
                  <th className="py-2 px-3">الحالة</th>
                  <th className="py-2 px-3">إجراءات</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={6} className="py-8 text-center text-muted-foreground">جارٍ التحميل...</td></tr>
                ) : rows.length === 0 ? (
                  <tr><td colSpan={6} className="py-8 text-center text-muted-foreground">لا توجد أوامر شراء</td></tr>
                ) : rows.map((row) => (
                  <tr key={row._id} className="border-b last:border-0 hover:bg-muted/40">
                    <td className="py-2 px-3 font-mono text-xs">{row.orderNumber}</td>
                    <td className="py-2 px-3 text-xs">{new Date(row.date).toLocaleDateString(DATE_LOCALE)}</td>
                    <td className="py-2 px-3">{row.supplier?.name || '-'}</td>
                    <td className="py-2 px-3">{row.grandTotal?.toLocaleString(NUMBER_LOCALE)}</td>
                    <td className="py-2 px-3"><Badge variant={statusVariant[row.status] as 'default' | 'destructive' | 'secondary'}>{statusLabels[row.status] || row.status}</Badge></td>
                    <td className="py-2 px-3"><RowActions>
                        {row.status === 'draft' && canApprove && (
                          <Button variant="default" size="sm" onClick={() => void issuePO(row)}><Send className="h-3.5 w-3.5 ml-1" /> إصدار</Button>
                        )}
                        {row.status === 'partially_received' && canApprove && (
                          <Button variant="default" size="sm" onClick={() => void closePO(row)}><CheckCircle className="h-3.5 w-3.5 ml-1" /> إغلاق</Button>
                        )}
                        {(row.status === 'draft' || row.status === 'issued') && canCancel && (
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

      {/* Create PO */}
      <Modal isOpen={formOpen} onClose={() => setFormOpen(false)} title="أمر شراء جديد">
        <div className="space-y-3 max-h-[60vh] overflow-y-auto">
          <Select label="المورد *" value={selectedSupplier} onChange={(e) => setSelectedSupplier(e.target.value)} options={[{ value: '', label: '— اختر المورد —' }, ...suppliers.map((s) => ({ value: s._id, label: s.name }))]} />
          <Input label="تاريخ التسليم المتوقع" type="date" value={expectedDate} onChange={(e) => setExpectedDate(e.target.value)} />
          <div className="border-t pt-3 space-y-2">
            <p className="text-sm font-medium">عناصر الأمر</p>
            {items.map((item, i) => (
              <div key={i} className="grid grid-cols-1 sm:grid-cols-5 gap-2 items-end">
                <Input label="الصنف *" value={item.itemName} onChange={(e) => updateItem(i, 'itemName', e.target.value)} />
                <Input label="الكمية *" type="number" value={item.quantity} onChange={(e) => updateItem(i, 'quantity', e.target.value)} />
                <Input label="تكلفة الوحدة" type="number" value={item.unitCost} onChange={(e) => updateItem(i, 'unitCost', e.target.value)} />
                <Input label="ضريبة %" type="number" value={item.gstPercent} onChange={(e) => updateItem(i, 'gstPercent', e.target.value)} />
                <Button variant="ghost" size="sm" className="text-destructive justify-self-end" onClick={() => removeItem(i)}><Trash2 className="h-4 w-4" /></Button>
              </div>
            ))}
            <Button variant="outline" size="sm" onClick={addItem}><PlusCircle className="h-4 w-4 ml-1" /> إضافة صنف</Button>
          </div>
          <div className="border-t pt-3 grid grid-cols-3 gap-2 text-sm text-center">
            <div className="rounded-lg border p-2"><p className="text-muted-foreground">المجموع الفرعي</p><p className="font-bold">{totals.subtotal.toLocaleString(NUMBER_LOCALE)}</p></div>
            <div className="rounded-lg border p-2"><p className="text-muted-foreground">إجمالي الضريبة</p><p className="font-bold">{totals.gstTotal.toLocaleString(NUMBER_LOCALE)}</p></div>
            <div className="rounded-lg border p-2"><p className="text-muted-foreground">الإجمالي</p><p className="font-bold text-primary">{totals.grandTotal.toLocaleString(NUMBER_LOCALE)}</p></div>
          </div>
        </div>
        <div className="flex justify-end gap-2 mt-4">
          <Button variant="outline" onClick={() => setFormOpen(false)}>إلغاء</Button>
          <Button onClick={() => void submitPO()}>إنشاء أمر الشراء</Button>
        </div>
      </Modal>

      {/* Cancel Modal */}
      <Modal isOpen={!!cancelTarget} onClose={() => setCancelTarget(null)} title="إلغاء أمر الشراء">
        <Input label="سبب الإلغاء *" value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} />
        <div className="flex justify-end gap-2 mt-4">
          <Button variant="outline" onClick={() => setCancelTarget(null)}>إلغاء</Button>
          <Button variant="destructive" onClick={() => void cancel()}>تأكيد الإلغاء</Button>
        </div>
      </Modal>
    </div>
  );
}
