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
import { procurementApi, inventoryApi } from '@/lib/api';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';
import { useAppSelector } from '@/hooks/redux';
import toast from 'react-hot-toast';
import { FileQuestion, PlusCircle, Send, XCircle, UserPlus, UserMinus, GitCompare, Trash2 } from 'lucide-react';

interface RFQRow {
  _id: string;
  rfqNumber: string;
  title: string;
  responseDeadline: string;
  status: string;
  suppliers?: Array<{ supplier: { _id?: string; name?: string } | string; status?: string }>;
  items?: Array<{ inventoryItem?: { _id?: string; name?: string; code?: string } | string; quantity?: number; unit?: string; targetPrice?: number }>;
}

interface SupplierOption { _id: string; name: string; }
interface ItemOption { value: string; label: string; }

interface RFQItem {
  inventoryItem: string;
  quantity: string;
  unit: string;
  targetPrice: string;
}

const statusLabels: Record<string, string> = {
  draft: 'مسودة',
  issued: 'صادرة',
  quotation_received: 'استلمت عروضاً',
  comparison: 'مقارنة',
  awarded: 'مُنحت',
  cancelled: 'ملغاة',
};

const statusVariant: Record<string, string> = {
  draft: 'secondary',
  issued: 'default',
  quotation_received: 'success',
  comparison: 'warning',
  awarded: 'default',
  cancelled: 'destructive',
};

export default function RFQManager() {
  const user = useAppSelector((s) => s.auth.user);
  const canManage = hasPermission(user?.permissions, PERMISSIONS.PROCUREMENT_MANAGE_RFQ);
  const canIssue = hasPermission(user?.permissions, PERMISSIONS.PROCUREMENT_ISSUE_RFQ);
  const canViewQuotations = hasPermission(user?.permissions, PERMISSIONS.PROCUREMENT_VIEW_QUOTATIONS);

  const [rows, setRows] = useState<RFQRow[]>([]);
  const [pageState, setPageState] = useState<PaginationState>({ page: 1, pages: 1, total: 0 });
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);

  const [formOpen, setFormOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [responseDeadline, setResponseDeadline] = useState('');
  const [supplierIds, setSupplierIds] = useState<string[]>([]);
  const [items, setItems] = useState<RFQItem[]>([{ inventoryItem: '', quantity: '', unit: '', targetPrice: '' }]);
  const [itemOptions, setItemOptions] = useState<ItemOption[]>([]);
  const [supplierOptions, setSupplierOptions] = useState<SupplierOption[]>([]);

  const [cancelTarget, setCancelTarget] = useState<RFQRow | null>(null);
  const [cancelReason, setCancelReason] = useState('');

  const [addSupplierTarget, setAddSupplierTarget] = useState<RFQRow | null>(null);
  const [addSupplierId, setAddSupplierId] = useState('');

  const [compareTarget, setCompareTarget] = useState<RFQRow | null>(null);
  const [compareData, setCompareData] = useState<any>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await procurementApi.listRFQs({ status: statusFilter || undefined, page: pageState.page, limit: 10 });
      const d = res.data as { data?: RFQRow[]; pagination?: PaginationState };
      setRows(d.data || []);
      if (d.pagination) setPageState(d.pagination);
    } catch {
      toast.error('تعذر تحميل طلبات عروض الأسعار');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, pageState.page]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    procurementApi.listSuppliers({ limit: 200 })
      .then((r) => setSupplierOptions(((r.data as { data?: SupplierOption[] }).data) || []))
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

  const updateItem = (i: number, field: keyof RFQItem, val: string) => {
    setItems((prev) => prev.map((it, idx) => (idx === i ? { ...it, [field]: val } : it)));
  };
  const addItem = () => setItems((prev) => [...prev, { inventoryItem: '', quantity: '', unit: '', targetPrice: '' }]);
  const removeItem = (i: number) => setItems((prev) => prev.filter((_, idx) => idx !== i));

  const toggleSupplier = (id: string) => {
    setSupplierIds((prev) => prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]);
  };

  const submitRFQ = async () => {
    if (!title.trim()) return toast.error('عنوان طلب عرض الأسعار مطلوب');
    if (!responseDeadline) return toast.error('موعد الاستجابة مطلوب');
    const valid = items.filter((it) => it.inventoryItem && it.quantity);
    if (valid.length === 0) return toast.error('أضف صنفاً واحداً على الأقل');
    try {
      await procurementApi.createRFQ({
        title: title.trim(),
        responseDeadline,
        supplierIds,
        items: valid.map((it) => ({ inventoryItem: it.inventoryItem, quantity: Number(it.quantity), unit: it.unit || 'وحدة', targetPrice: it.targetPrice ? Number(it.targetPrice) : undefined })),
      });
      toast.success('تم إنشاء طلب عرض الأسعار');
      setFormOpen(false);
      setTitle('');
      setResponseDeadline('');
      setSupplierIds([]);
      setItems([{ inventoryItem: '', quantity: '', unit: '', targetPrice: '' }]);
      void load();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(msg || 'فشل إنشاء طلب عرض الأسعار');
    }
  };

  const issueRFQ = async (row: RFQRow) => {
    try {
      await procurementApi.issueRFQ(row._id);
      toast.success('تم إصدار طلب عرض الأسعار');
      void load();
    } catch {
      toast.error('تعذر إصدار طلب عرض الأسعار');
    }
  };

  const cancel = async () => {
    if (!cancelTarget || !cancelReason.trim()) return toast.error('أدخل سبب الإلغاء');
    try {
      await procurementApi.cancelRFQ(cancelTarget._id, cancelReason.trim());
      toast.success('تم إلغاء طلب عرض الأسعار');
      setCancelTarget(null);
      setCancelReason('');
      void load();
    } catch {
      toast.error('تعذر إلغاء طلب عرض الأسعار');
    }
  };

  const confirmRemoveSupplier = async (row: RFQRow, supplierId: string) => {
    try {
      await procurementApi.removeSupplierFromRFQ(row._id, supplierId);
      toast.success('تمت إزالة المورد');
      void load();
    } catch {
      toast.error('تعذرت إزالة المورد');
    }
  };

  const confirmAddSupplier = async () => {
    if (!addSupplierTarget || !addSupplierId) return toast.error('اختر مورداً');
    try {
      await procurementApi.addSupplierToRFQ(addSupplierTarget._id, addSupplierId);
      toast.success('تمت إضافة المورد');
      setAddSupplierTarget(null);
      setAddSupplierId('');
      void load();
    } catch {
      toast.error('تعذرت إضافة المورد');
    }
  };

  const openCompare = async (row: RFQRow) => {
    setCompareTarget(row);
    setCompareData(null);
    try {
      const res = await procurementApi.compareQuotations(row._id);
      setCompareData(res.data as any);
    } catch {
      toast.error('تعذر مقارنة العروض');
    }
  };

  const resolveSupplierName = (supplier: { name?: string } | string | undefined): string => {
    if (!supplier) return '-';
    if (typeof supplier === 'string') return supplier;
    return supplier.name || '-';
  };
  const resolveSupplierId = (supplier: { _id?: string } | string | undefined): string => {
    if (!supplier) return '';
    if (typeof supplier === 'string') return supplier;
    return supplier._id || '';
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <CardTitle className="flex items-center gap-2 text-lg"><FileQuestion className="h-5 w-5 text-primary" /> طلبات عروض الأسعار</CardTitle>
          {canManage && (
            <Button onClick={() => setFormOpen(true)} size="sm"><PlusCircle className="h-4 w-4 ml-1" /> طلب عرض جديد</Button>
          )}
        </CardHeader>
        <CardContent>
          <div className="flex flex-col sm:flex-row gap-3 mb-4">
            <Select className="sm:w-48" value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPageState((p) => ({ ...p, page: 1 })); }} options={[{ value: '', label: 'كل الحالات' }, { value: 'draft', label: 'مسودة' }, { value: 'issued', label: 'صادرة' }, { value: 'quotation_received', label: 'استلمت عروضاً' }, { value: 'comparison', label: 'مقارنة' }, { value: 'awarded', label: 'مُنحت' }, { value: 'cancelled', label: 'ملغاة' }]} />
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-right text-muted-foreground border-b">
                  <th className="py-2 px-3">الرقم</th>
                  <th className="py-2 px-3">العنوان</th>
                  <th className="py-2 px-3">الموعد النهائي</th>
                  <th className="py-2 px-3">الموردون</th>
                  <th className="py-2 px-3">الحالة</th>
                  <th className="py-2 px-3">إجراءات</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={6} className="py-8 text-center text-muted-foreground">جارٍ التحميل...</td></tr>
                ) : rows.length === 0 ? (
                  <tr><td colSpan={6} className="py-8 text-center text-muted-foreground">لا توجد طلبات</td></tr>
                ) : rows.map((row) => (
                  <tr key={row._id} className="border-b last:border-0 hover:bg-muted/40">
                    <td className="py-2 px-3 font-mono text-xs">{row.rfqNumber}</td>
                    <td className="py-2 px-3">{row.title}</td>
                    <td className="py-2 px-3 text-xs">{new Date(row.responseDeadline).toLocaleDateString(DATE_LOCALE)}</td>
                    <td className="py-2 px-3">
                      <div className="flex flex-wrap gap-1">
                        {(row.suppliers || []).map((s, idx) => (
                          <span key={idx} className="inline-flex items-center gap-1">
                            <Badge variant="secondary">{resolveSupplierName(s.supplier)}</Badge>
                            {canManage && (row.status === 'draft' || row.status === 'issued') && (
                              <button onClick={() => void confirmRemoveSupplier(row, resolveSupplierId(s.supplier))} className="text-destructive hover:opacity-70">
                                <UserMinus className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="py-2 px-3"><Badge variant={statusVariant[row.status] as 'default' | 'destructive' | 'secondary' | 'success' | 'warning'}>{statusLabels[row.status] || row.status}</Badge></td>
                    <td className="py-2 px-3"><RowActions>
                        {row.status === 'draft' && canIssue && (
                          <Button variant="default" size="sm" onClick={() => void issueRFQ(row)}><Send className="h-3.5 w-3.5 ml-1" /> إصدار</Button>
                        )}
                        {(row.status === 'draft' || row.status === 'issued') && canManage && (
                          <Button variant="outline" size="sm" onClick={() => { setAddSupplierTarget(row); setAddSupplierId(''); }}><UserPlus className="h-3.5 w-3.5 ml-1" /> إضافة مورد</Button>
                        )}
                        {canViewQuotations && (row.status === 'quotation_received' || row.status === 'comparison' || row.status === 'awarded') && (
                          <Button variant="outline" size="sm" onClick={() => void openCompare(row)}><GitCompare className="h-3.5 w-3.5 ml-1" /> مقارنة</Button>
                        )}
                        {(row.status === 'draft' || row.status === 'issued') && canManage && (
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

      {/* Create RFQ */}
      <Modal isOpen={formOpen} onClose={() => setFormOpen(false)} title="طلب عرض أسعار جديد" size="lg">
        <div className="space-y-3 max-h-[60vh] overflow-y-auto">
          <Input label="العنوان *" value={title} onChange={(e) => setTitle(e.target.value)} />
          <Input label="موعد الاستجابة *" type="date" value={responseDeadline} onChange={(e) => setResponseDeadline(e.target.value)} />
          <div className="border-t pt-3">
            <p className="text-sm font-medium mb-2">الموردون المدعوون</p>
            <div className="flex flex-wrap gap-2">
              {supplierOptions.map((s) => (
                <button
                  key={s._id}
                  onClick={() => toggleSupplier(s._id)}
                  className={`px-3 py-1 text-xs rounded-full border ${supplierIds.includes(s._id) ? 'bg-primary/10 text-primary border-primary' : 'bg-background border-input text-muted-foreground'}`}
                >
                  {s.name}
                </button>
              ))}
            </div>
          </div>
          <div className="border-t pt-3 space-y-2">
            <p className="text-sm font-medium">عناصر الطلب</p>
            {items.map((item, i) => (
              <div key={i} className="grid grid-cols-1 sm:grid-cols-5 gap-2 items-end">
                <Select className="sm:col-span-2" label="الصنف *" value={item.inventoryItem} onChange={(e) => updateItem(i, 'inventoryItem', e.target.value)} options={[{ value: '', label: '— اختر الصنف —' }, ...itemOptions]} />
                <Input label="الكمية *" type="number" value={item.quantity} onChange={(e) => updateItem(i, 'quantity', e.target.value)} />
                <Input label="الوحدة" value={item.unit} onChange={(e) => updateItem(i, 'unit', e.target.value)} />
                <div className="flex items-end gap-1">
                  <Input label="السعر المستهدف" type="number" value={item.targetPrice} onChange={(e) => updateItem(i, 'targetPrice', e.target.value)} />
                  <Button variant="ghost" size="sm" className="text-destructive" onClick={() => removeItem(i)}><Trash2 className="h-4 w-4" /></Button>
                </div>
              </div>
            ))}
            <Button variant="outline" size="sm" onClick={addItem}><PlusCircle className="h-4 w-4 ml-1" /> إضافة صنف</Button>
          </div>
        </div>
        <div className="flex justify-end gap-2 mt-4">
          <Button variant="outline" onClick={() => setFormOpen(false)}>إلغاء</Button>
          <Button onClick={() => void submitRFQ()}>إنشاء الطلب</Button>
        </div>
      </Modal>

      {/* Add supplier */}
      <Modal isOpen={!!addSupplierTarget} onClose={() => setAddSupplierTarget(null)} title="إضافة مورد">
        <Select value={addSupplierId} onChange={(e) => setAddSupplierId(e.target.value)} options={[{ value: '', label: '— اختر المورد —' }, ...supplierOptions.map((s) => ({ value: s._id, label: s.name }))]} />
        <div className="flex justify-end gap-2 mt-4">
          <Button variant="outline" onClick={() => setAddSupplierTarget(null)}>إلغاء</Button>
          <Button onClick={() => void confirmAddSupplier()}>إضافة</Button>
        </div>
      </Modal>

      {/* Cancel */}
      <Modal isOpen={!!cancelTarget} onClose={() => setCancelTarget(null)} title="إلغاء طلب عرض الأسعار">
        <Input label="سبب الإلغاء *" value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} />
        <div className="flex justify-end gap-2 mt-4">
          <Button variant="outline" onClick={() => setCancelTarget(null)}>إلغاء</Button>
          <Button variant="destructive" onClick={() => void cancel()}>تأكيد الإلغاء</Button>
        </div>
      </Modal>

      {/* Compare */}
      <Modal isOpen={!!compareTarget} onClose={() => setCompareTarget(null)} title={`مقارنة العروض - ${compareTarget?.title ?? ''}`} size="lg">
        {compareData ? (
          <div className="space-y-4">
            {compareData.overallComparison && compareData.overallComparison.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-right text-muted-foreground border-b">
                      <th className="py-2 px-3">المورد</th>
                      <th className="py-2 px-3">الإجمالي</th>
                      <th className="py-2 px-3">أيام التسليم</th>
                      <th className="py-2 px-3">عدد الأصناف</th>
                    </tr>
                  </thead>
                  <tbody>
                    {compareData.overallComparison.map((c: any, idx: number) => (
                      <tr key={idx} className="border-b last:border-0">
                        <td className="py-2 px-3">{resolveSupplierName(c.supplier)}</td>
                        <td className="py-2 px-3">{c.totalAmount?.toLocaleString(NUMBER_LOCALE)}</td>
                        <td className="py-2 px-3">{c.leadTimeDays ?? '-'}</td>
                        <td className="py-2 px-3">{c.itemCoverage}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-center text-muted-foreground py-4">لا توجد عروض للمقارنة</p>
            )}
          </div>
        ) : (
          <p className="text-center text-muted-foreground py-4">جارٍ التحميل...</p>
        )}
      </Modal>
    </div>
  );
}
