'use client';
import RowActions from '@/components/shared/RowActions';
import { NUMBER_LOCALE } from '@/lib/format';

import { useCallback, useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Modal } from '@/components/ui/modal';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import Pagination, { PaginationState } from '@/components/shared/Pagination';
import { procurementApi, inventoryApi } from '@/lib/api';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';
import { useAppSelector } from '@/hooks/redux';
import toast from 'react-hot-toast';
import { PackageX, PlusCircle, Send, CheckCircle, PackageCheck, XCircle, Trash2 } from 'lucide-react';

interface ReturnRow {
  _id: string;
  returnNumber: string;
  returnDate: string;
  reason: string;
  status: string;
  totalAmount: number;
  purchaseOrder?: { _id?: string; poNumber?: string };
  supplier?: { _id?: string; name?: string };
  items?: Array<{ inventoryItem?: { _id?: string; name?: string; code?: string } | string; quantity?: number; unitPrice?: number }>;
}

interface SupplierOption { _id: string; name: string; }
interface POOption { _id: string; poNumber: string; }
interface ItemOption { value: string; label: string; }

interface ReturnItem {
  inventoryItem: string;
  quantity: string;
  unitPrice: string;
}

const statusLabels: Record<string, string> = {
  draft: 'مسودة',
  submitted: 'مقدمة',
  approved: 'موافقة',
  processed: 'تمت المعالجة',
  cancelled: 'ملغاة',
};

const statusVariant: Record<string, string> = {
  draft: 'secondary',
  submitted: 'default',
  approved: 'success',
  processed: 'default',
  cancelled: 'destructive',
};

export default function PurchaseReturnManager() {
  const user = useAppSelector((s) => s.auth.user);
  const canCreate = hasPermission(user?.permissions, PERMISSIONS.PROCUREMENT_CREATE_RETURN);
  const canApprove = hasPermission(user?.permissions, PERMISSIONS.PROCUREMENT_APPROVE_RETURN);
  const canProcess = hasPermission(user?.permissions, PERMISSIONS.PROCUREMENT_PROCESS_RETURN);
  const canCancel = hasPermission(user?.permissions, PERMISSIONS.PROCUREMENT_CANCEL_RETURN);

  const [rows, setRows] = useState<ReturnRow[]>([]);
  const [pageState, setPageState] = useState<PaginationState>({ page: 1, pages: 1, total: 0 });
  const [statusFilter, setStatusFilter] = useState('');
  const [supplierFilter, setSupplierFilter] = useState('');
  const [loading, setLoading] = useState(true);

  const [formOpen, setFormOpen] = useState(false);
  const [pos, setPos] = useState<POOption[]>([]);
  const [suppliers, setSuppliers] = useState<SupplierOption[]>([]);
  const [itemOptions, setItemOptions] = useState<ItemOption[]>([]);
  const [selectedPO, setSelectedPO] = useState('');
  const [reason, setReason] = useState('');
  const [items, setItems] = useState<ReturnItem[]>([{ inventoryItem: '', quantity: '', unitPrice: '' }]);

  const [cancelTarget, setCancelTarget] = useState<ReturnRow | null>(null);
  const [cancelReason, setCancelReason] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await procurementApi.listReturns({
        status: statusFilter || undefined,
        supplierId: supplierFilter || undefined,
        page: pageState.page,
        limit: 10,
      });
      const d = res.data as { data?: ReturnRow[]; pagination?: PaginationState };
      setRows(d.data || []);
      if (d.pagination) setPageState(d.pagination);
    } catch {
      toast.error('تعذر تحميل مرتجعات الشراء');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, supplierFilter, pageState.page]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    procurementApi.listSuppliers({ limit: 200 })
      .then((r) => setSuppliers(((r.data as { data?: SupplierOption[] }).data) || []))
      .catch(() => undefined);
    procurementApi.listPOs({ status: 'issued', limit: 200 })
      .then((r) => setPos(((r.data as { data?: POOption[] }).data) || []))
      .catch(() => undefined);
    inventoryApi.getStock({ limit: 500 })
      .then((r) => {
        const d = r.data as { stock?: Array<{ item?: { _id: string; name: string; code: string } }> };
        const iMap = new Map<string, ItemOption>();
        (d.stock || []).forEach((s) => {
          if (s.item && !iMap.has(s.item._id)) iMap.set(s.item._id, { value: s.item._id, label: `${s.item.name} (${s.item.code})` });
        });
        setItemOptions(Array.from(iMap.values()));
      })
      .catch(() => undefined);
  }, []);

  const updateItem = (i: number, field: keyof ReturnItem, val: string) => {
    setItems((prev) => prev.map((it, idx) => (idx === i ? { ...it, [field]: val } : it)));
  };
  const addItem = () => setItems((prev) => [...prev, { inventoryItem: '', quantity: '', unitPrice: '' }]);
  const removeItem = (i: number) => setItems((prev) => prev.filter((_, idx) => idx !== i));

  const submitReturn = async () => {
    if (!selectedPO) return toast.error('اختر أمر الشراء');
    if (!reason.trim()) return toast.error('سبب المرتجع مطلوب');
    const valid = items.filter((it) => it.inventoryItem && it.quantity);
    if (valid.length === 0) return toast.error('أضف صنفاً واحداً على الأقل');
    try {
      await procurementApi.createReturn({
        purchaseOrderId: selectedPO,
        reason: reason.trim(),
        items: valid.map((it) => ({ inventoryItem: it.inventoryItem, quantity: Number(it.quantity), unitPrice: Number(it.unitPrice) || 0 })),
      });
      toast.success('تم إنشاء المرتجع');
      setFormOpen(false);
      setSelectedPO('');
      setReason('');
      setItems([{ inventoryItem: '', quantity: '', unitPrice: '' }]);
      void load();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(msg || 'فشل إنشاء المرتجع');
    }
  };

  const submitForApproval = async (row: ReturnRow) => {
    try {
      await procurementApi.submitReturn(row._id);
      toast.success('تم إرسال المرتجع');
      void load();
    } catch {
      toast.error('تعذر إرسال المرتجع');
    }
  };

  const approve = async (row: ReturnRow) => {
    try {
      await procurementApi.approveReturn(row._id);
      toast.success('تمت الموافقة على المرتجع');
      void load();
    } catch {
      toast.error('تعذرت الموافقة على المرتجع');
    }
  };

  const process = async (row: ReturnRow) => {
    try {
      await procurementApi.processReturn(row._id);
      toast.success('تمت معالجة المرتجع');
      void load();
    } catch {
      toast.error('تعذرت معالجة المرتجع');
    }
  };

  const cancel = async () => {
    if (!cancelTarget || !cancelReason.trim()) return toast.error('أدخل سبب الإلغاء');
    try {
      await procurementApi.cancelReturn(cancelTarget._id, cancelReason.trim());
      toast.success('تم إلغاء المرتجع');
      setCancelTarget(null);
      setCancelReason('');
      void load();
    } catch {
      toast.error('تعذر إلغاء المرتجع');
    }
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <CardTitle className="flex items-center gap-2 text-lg"><PackageX className="h-5 w-5 text-primary" /> مرتجعات الشراء</CardTitle>
          {canCreate && (
            <Button onClick={() => setFormOpen(true)} size="sm"><PlusCircle className="h-4 w-4 ml-1" /> مرتجع جديد</Button>
          )}
        </CardHeader>
        <CardContent>
          <div className="flex flex-col sm:flex-row gap-3 mb-4">
            <Select className="sm:w-48" value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPageState((p) => ({ ...p, page: 1 })); }} options={[{ value: '', label: 'كل الحالات' }, { value: 'draft', label: 'مسودة' }, { value: 'submitted', label: 'مقدمة' }, { value: 'approved', label: 'موافقة' }, { value: 'processed', label: 'تمت المعالجة' }, { value: 'cancelled', label: 'ملغاة' }]} />
            <Select className="sm:w-48" value={supplierFilter} onChange={(e) => { setSupplierFilter(e.target.value); setPageState((p) => ({ ...p, page: 1 })); }} options={[{ value: '', label: 'كل الموردين' }, ...suppliers.map((s) => ({ value: s._id, label: s.name }))]} />
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-right text-muted-foreground border-b">
                  <th className="py-2 px-3">رقم المرتجع</th>
                  <th className="py-2 px-3">أمر الشراء</th>
                  <th className="py-2 px-3">المورد</th>
                  <th className="py-2 px-3">المبلغ</th>
                  <th className="py-2 px-3">السبب</th>
                  <th className="py-2 px-3">الحالة</th>
                  <th className="py-2 px-3">إجراءات</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={7} className="py-8 text-center text-muted-foreground">جارٍ التحميل...</td></tr>
                ) : rows.length === 0 ? (
                  <tr><td colSpan={7} className="py-8 text-center text-muted-foreground">لا توجد مرتجعات</td></tr>
                ) : rows.map((row) => (
                  <tr key={row._id} className="border-b last:border-0 hover:bg-muted/40">
                    <td className="py-2 px-3 font-mono text-xs">{row.returnNumber}</td>
                    <td className="py-2 px-3 text-xs">{row.purchaseOrder?.poNumber || '-'}</td>
                    <td className="py-2 px-3">{row.supplier?.name || '-'}</td>
                    <td className="py-2 px-3">{row.totalAmount?.toLocaleString(NUMBER_LOCALE)}</td>
                    <td className="py-2 px-3 text-xs max-w-[200px] truncate">{row.reason}</td>
                    <td className="py-2 px-3"><Badge variant={statusVariant[row.status] as 'default' | 'destructive' | 'secondary' | 'success'}>{statusLabels[row.status] || row.status}</Badge></td>
                    <td className="py-2 px-3"><RowActions>
                        {row.status === 'draft' && canCreate && (
                          <Button variant="outline" size="sm" onClick={() => void submitForApproval(row)}><Send className="h-3.5 w-3.5 ml-1" /> إرسال</Button>
                        )}
                        {row.status === 'submitted' && canApprove && (
                          <Button variant="default" size="sm" onClick={() => void approve(row)}><CheckCircle className="h-3.5 w-3.5 ml-1" /> موافقة</Button>
                        )}
                        {row.status === 'approved' && canProcess && (
                          <Button variant="default" size="sm" onClick={() => void process(row)}><PackageCheck className="h-3.5 w-3.5 ml-1" /> معالجة</Button>
                        )}
                        {(row.status === 'draft' || row.status === 'submitted') && canCancel && (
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

      {/* Create */}
      <Modal isOpen={formOpen} onClose={() => setFormOpen(false)} title="مرتجع شراء جديد" size="lg">
        <div className="space-y-3 max-h-[60vh] overflow-y-auto">
          <Select label="أمر الشراء *" value={selectedPO} onChange={(e) => setSelectedPO(e.target.value)} options={[{ value: '', label: '— اختر أمر الشراء —' }, ...pos.map((p) => ({ value: p._id, label: p.poNumber }))]} />
          <Input label="سبب المرتجع *" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="مثال: تلف أو وصول غير مطابق" />
          <div className="border-t pt-3 space-y-2">
            <p className="text-sm font-medium">عناصر المرتجع</p>
            {items.map((item, i) => (
              <div key={i} className="grid grid-cols-1 sm:grid-cols-4 gap-2 items-end">
                <Select className="sm:col-span-2" label="الصنف *" value={item.inventoryItem} onChange={(e) => updateItem(i, 'inventoryItem', e.target.value)} options={[{ value: '', label: '— اختر الصنف —' }, ...itemOptions]} />
                <Input label="الكمية *" type="number" value={item.quantity} onChange={(e) => updateItem(i, 'quantity', e.target.value)} />
                <div className="flex items-end gap-1">
                  <Input label="سعر الوحدة" type="number" value={item.unitPrice} onChange={(e) => updateItem(i, 'unitPrice', e.target.value)} />
                  <Button variant="ghost" size="sm" className="text-destructive" onClick={() => removeItem(i)}><Trash2 className="h-4 w-4" /></Button>
                </div>
              </div>
            ))}
            <Button variant="outline" size="sm" onClick={addItem}><PlusCircle className="h-4 w-4 ml-1" /> إضافة صنف</Button>
          </div>
        </div>
        <div className="flex justify-end gap-2 mt-4">
          <Button variant="outline" onClick={() => setFormOpen(false)}>إلغاء</Button>
          <Button onClick={() => void submitReturn()}>إنشاء المرتجع</Button>
        </div>
      </Modal>

      {/* Cancel */}
      <Modal isOpen={!!cancelTarget} onClose={() => setCancelTarget(null)} title="إلغاء المرتجع">
        <Input label="سبب الإلغاء *" value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} />
        <div className="flex justify-end gap-2 mt-4">
          <Button variant="outline" onClick={() => setCancelTarget(null)}>إلغاء</Button>
          <Button variant="destructive" onClick={() => void cancel()}>تأكيد الإلغاء</Button>
        </div>
      </Modal>
    </div>
  );
}
