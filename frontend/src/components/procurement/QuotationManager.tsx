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
import { FileCheck, PlusCircle, Send, CheckCircle, XCircle, Trash2 } from 'lucide-react';

interface QuotationRow {
  _id: string;
  quotationNumber: string;
  quotationDate: string;
  validUntil: string;
  status: string;
  totalAmount: number;
  supplier?: { _id?: string; name?: string };
  rfq?: { _id?: string; rfqNumber?: string; title?: string };
}

interface SupplierOption { _id: string; name: string; }
interface RFQOption { _id: string; rfqNumber: string; title: string; }
interface ItemOption { value: string; label: string; }

interface QuoteItem {
  inventoryItem: string;
  quantity: string;
  unitPrice: string;
}

const statusLabels: Record<string, string> = {
  draft: 'مسودة',
  submitted: 'مقدمة',
  selected: 'مختارة',
  rejected: 'مرفوضة',
  expired: 'منتهية',
};

const statusVariant: Record<string, string> = {
  draft: 'secondary',
  submitted: 'default',
  selected: 'success',
  rejected: 'destructive',
  expired: 'secondary',
};

export default function QuotationManager() {
  const user = useAppSelector((s) => s.auth.user);
  const canCreate = hasPermission(user?.permissions, PERMISSIONS.PROCUREMENT_CREATE_QUOTATION);
  const canSelect = hasPermission(user?.permissions, PERMISSIONS.PROCUREMENT_SELECT_QUOTATION);
  const canReject = hasPermission(user?.permissions, PERMISSIONS.PROCUREMENT_REJECT_QUOTATION);

  const [rows, setRows] = useState<QuotationRow[]>([]);
  const [pageState, setPageState] = useState<PaginationState>({ page: 1, pages: 1, total: 0 });
  const [statusFilter, setStatusFilter] = useState('');
  const [rfqFilter, setRfqFilter] = useState('');
  const [supplierFilter, setSupplierFilter] = useState('');
  const [loading, setLoading] = useState(true);

  const [formOpen, setFormOpen] = useState(false);
  const [rfqs, setRfqs] = useState<RFQOption[]>([]);
  const [suppliers, setSuppliers] = useState<SupplierOption[]>([]);
  const [itemOptions, setItemOptions] = useState<ItemOption[]>([]);
  const [selectedRfq, setSelectedRfq] = useState('');
  const [selectedSupplier, setSelectedSupplier] = useState('');
  const [validUntil, setValidUntil] = useState('');
  const [items, setItems] = useState<QuoteItem[]>([{ inventoryItem: '', quantity: '', unitPrice: '' }]);

  const [rejectTarget, setRejectTarget] = useState<QuotationRow | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await procurementApi.listQuotations({
        status: statusFilter || undefined,
        rfqId: rfqFilter || undefined,
        supplierId: supplierFilter || undefined,
        page: pageState.page,
        limit: 10,
      });
      const d = res.data as { data?: QuotationRow[]; pagination?: PaginationState };
      setRows(d.data || []);
      if (d.pagination) setPageState(d.pagination);
    } catch {
      toast.error('تعذر تحميل عروض الأسعار');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, rfqFilter, supplierFilter, pageState.page]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    procurementApi.listSuppliers({ limit: 200 })
      .then((r) => setSuppliers(((r.data as { data?: SupplierOption[] }).data) || []))
      .catch(() => undefined);
    procurementApi.listRFQs({ limit: 200 })
      .then((r) => setRfqs(((r.data as { data?: RFQOption[] }).data) || []))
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

  const updateItem = (i: number, field: keyof QuoteItem, val: string) => {
    setItems((prev) => prev.map((it, idx) => (idx === i ? { ...it, [field]: val } : it)));
  };
  const addItem = () => setItems((prev) => [...prev, { inventoryItem: '', quantity: '', unitPrice: '' }]);
  const removeItem = (i: number) => setItems((prev) => prev.filter((_, idx) => idx !== i));

  const submitQuotation = async () => {
    if (!selectedRfq) return toast.error('اختر طلب عرض الأسعار');
    if (!selectedSupplier) return toast.error('اختر المورد');
    if (!validUntil) return toast.error('تاريخ الصلاحية مطلوب');
    const valid = items.filter((it) => it.inventoryItem && it.quantity && it.unitPrice);
    if (valid.length === 0) return toast.error('أضف صنفاً واحداً على الأقل بسعر');
    try {
      await procurementApi.createQuotation({
        rfqId: selectedRfq,
        supplierId: selectedSupplier,
        validUntil,
        items: valid.map((it) => ({ inventoryItem: it.inventoryItem, quantity: Number(it.quantity), unitPrice: Number(it.unitPrice) })),
      });
      toast.success('تم إنشاء عرض الأسعار');
      setFormOpen(false);
      setSelectedRfq('');
      setSelectedSupplier('');
      setValidUntil('');
      setItems([{ inventoryItem: '', quantity: '', unitPrice: '' }]);
      void load();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(msg || 'فشل إنشاء عرض الأسعار');
    }
  };

  const submitForReview = async (row: QuotationRow) => {
    try {
      await procurementApi.submitQuotation(row._id);
      toast.success('تم إرسال العرض');
      void load();
    } catch {
      toast.error('تعذر إرسال العرض');
    }
  };

  const selectQuotation = async (row: QuotationRow) => {
    try {
      await procurementApi.selectQuotation(row._id);
      toast.success('تم اختيار العرض');
      void load();
    } catch {
      toast.error('تعذر اختيار العرض');
    }
  };

  const reject = async () => {
    if (!rejectTarget || !rejectReason.trim()) return toast.error('أدخل سبب الرفض');
    try {
      await procurementApi.rejectQuotation(rejectTarget._id, rejectReason.trim());
      toast.success('تم رفض العرض');
      setRejectTarget(null);
      setRejectReason('');
      void load();
    } catch {
      toast.error('تعذر رفض العرض');
    }
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <CardTitle className="flex items-center gap-2 text-lg"><FileCheck className="h-5 w-5 text-primary" /> عروض الأسعار</CardTitle>
          {canCreate && (
            <Button onClick={() => setFormOpen(true)} size="sm"><PlusCircle className="h-4 w-4 ml-1" /> عرض جديد</Button>
          )}
        </CardHeader>
        <CardContent>
          <div className="flex flex-col sm:flex-row gap-3 mb-4">
            <Select className="sm:w-44" value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPageState((p) => ({ ...p, page: 1 })); }} options={[{ value: '', label: 'كل الحالات' }, { value: 'draft', label: 'مسودة' }, { value: 'submitted', label: 'مقدمة' }, { value: 'selected', label: 'مختارة' }, { value: 'rejected', label: 'مرفوضة' }, { value: 'expired', label: 'منتهية' }]} />
            <Select className="sm:w-48" value={rfqFilter} onChange={(e) => { setRfqFilter(e.target.value); setPageState((p) => ({ ...p, page: 1 })); }} options={[{ value: '', label: 'كل الطلبات' }, ...rfqs.map((r) => ({ value: r._id, label: `${r.rfqNumber} - ${r.title}` }))]} />
            <Select className="sm:w-48" value={supplierFilter} onChange={(e) => { setSupplierFilter(e.target.value); setPageState((p) => ({ ...p, page: 1 })); }} options={[{ value: '', label: 'كل الموردين' }, ...suppliers.map((s) => ({ value: s._id, label: s.name }))]} />
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-right text-muted-foreground border-b">
                  <th className="py-2 px-3">رقم العرض</th>
                  <th className="py-2 px-3">طلب الأسعار</th>
                  <th className="py-2 px-3">المورد</th>
                  <th className="py-2 px-3">الإجمالي</th>
                  <th className="py-2 px-3">الصلاحية</th>
                  <th className="py-2 px-3">الحالة</th>
                  <th className="py-2 px-3">إجراءات</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={7} className="py-8 text-center text-muted-foreground">جارٍ التحميل...</td></tr>
                ) : rows.length === 0 ? (
                  <tr><td colSpan={7} className="py-8 text-center text-muted-foreground">لا توجد عروض</td></tr>
                ) : rows.map((row) => (
                  <tr key={row._id} className="border-b last:border-0 hover:bg-muted/40">
                    <td className="py-2 px-3 font-mono text-xs">{row.quotationNumber}</td>
                    <td className="py-2 px-3 text-xs">{row.rfq?.rfqNumber || '-'}</td>
                    <td className="py-2 px-3">{row.supplier?.name || '-'}</td>
                    <td className="py-2 px-3">{row.totalAmount?.toLocaleString(NUMBER_LOCALE)}</td>
                    <td className="py-2 px-3 text-xs">{new Date(row.validUntil).toLocaleDateString(DATE_LOCALE)}</td>
                    <td className="py-2 px-3"><Badge variant={statusVariant[row.status] as 'default' | 'destructive' | 'secondary' | 'success'}>{statusLabels[row.status] || row.status}</Badge></td>
                    <td className="py-2 px-3"><RowActions>
                        {row.status === 'draft' && canCreate && (
                          <Button variant="outline" size="sm" onClick={() => void submitForReview(row)}><Send className="h-3.5 w-3.5 ml-1" /> إرسال</Button>
                        )}
                        {row.status === 'submitted' && canSelect && (
                          <Button variant="default" size="sm" onClick={() => void selectQuotation(row)}><CheckCircle className="h-3.5 w-3.5 ml-1" /> اختيار</Button>
                        )}
                        {(row.status === 'draft' || row.status === 'submitted') && canReject && (
                          <Button variant="destructive" size="sm" onClick={() => setRejectTarget(row)}><XCircle className="h-3.5 w-3.5 ml-1" /> رفض</Button>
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
      <Modal isOpen={formOpen} onClose={() => setFormOpen(false)} title="عرض أسعار جديد" size="lg">
        <div className="space-y-3 max-h-[60vh] overflow-y-auto">
          <Select label="طلب عرض الأسعار *" value={selectedRfq} onChange={(e) => setSelectedRfq(e.target.value)} options={[{ value: '', label: '— اختر الطلب —' }, ...rfqs.map((r) => ({ value: r._id, label: `${r.rfqNumber} - ${r.title}` }))]} />
          <Select label="المورد *" value={selectedSupplier} onChange={(e) => setSelectedSupplier(e.target.value)} options={[{ value: '', label: '— اختر المورد —' }, ...suppliers.map((s) => ({ value: s._id, label: s.name }))]} />
          <Input label="تاريخ الصلاحية *" type="date" value={validUntil} onChange={(e) => setValidUntil(e.target.value)} />
          <div className="border-t pt-3 space-y-2">
            <p className="text-sm font-medium">عناصر العرض</p>
            {items.map((item, i) => (
              <div key={i} className="grid grid-cols-1 sm:grid-cols-4 gap-2 items-end">
                <Select className="sm:col-span-2" label="الصنف *" value={item.inventoryItem} onChange={(e) => updateItem(i, 'inventoryItem', e.target.value)} options={[{ value: '', label: '— اختر الصنف —' }, ...itemOptions]} />
                <Input label="الكمية *" type="number" value={item.quantity} onChange={(e) => updateItem(i, 'quantity', e.target.value)} />
                <div className="flex items-end gap-1">
                  <Input label="سعر الوحدة *" type="number" value={item.unitPrice} onChange={(e) => updateItem(i, 'unitPrice', e.target.value)} />
                  <Button variant="ghost" size="sm" className="text-destructive" onClick={() => removeItem(i)}><Trash2 className="h-4 w-4" /></Button>
                </div>
              </div>
            ))}
            <Button variant="outline" size="sm" onClick={addItem}><PlusCircle className="h-4 w-4 ml-1" /> إضافة صنف</Button>
          </div>
        </div>
        <div className="flex justify-end gap-2 mt-4">
          <Button variant="outline" onClick={() => setFormOpen(false)}>إلغاء</Button>
          <Button onClick={() => void submitQuotation()}>إنشاء العرض</Button>
        </div>
      </Modal>

      {/* Reject */}
      <Modal isOpen={!!rejectTarget} onClose={() => setRejectTarget(null)} title="رفض عرض الأسعار">
        <Input label="سبب الرفض *" value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} />
        <div className="flex justify-end gap-2 mt-4">
          <Button variant="outline" onClick={() => setRejectTarget(null)}>إلغاء</Button>
          <Button variant="destructive" onClick={() => void reject()}>رفض</Button>
        </div>
      </Modal>
    </div>
  );
}
