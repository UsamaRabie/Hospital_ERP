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
import { procurementApi } from '@/lib/api';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';
import { useAppSelector } from '@/hooks/redux';
import toast from 'react-hot-toast';
import { FileText, PlusCircle, GitCompare, CheckCircle, Send, XCircle } from 'lucide-react';

interface InvoiceRow {
  _id: string;
  invoiceNumber: string;
  invoiceDate: string;
  dueDate?: string;
  status: string;
  matchingStatus: string;
  totalAmount: number;
  outstandingAmount?: number;
  supplier?: { _id?: string; name?: string };
  purchaseOrder?: { _id?: string; poNumber?: string };
}

interface SupplierOption { _id: string; name: string; }
interface POOption { _id: string; poNumber: string; }

const statusLabels: Record<string, string> = {
  draft: 'مسودة',
  matched: 'مطابقة',
  partially_matched: 'مطابقة جزئية',
  mismatch: 'عدم تطابق',
  approved: 'موافقة',
  posted: 'مُنشرة',
  cancelled: 'ملغاة',
};

const statusVariant: Record<string, string> = {
  draft: 'secondary',
  matched: 'success',
  partially_matched: 'warning',
  mismatch: 'destructive',
  approved: 'default',
  posted: 'default',
  cancelled: 'destructive',
};

const matchingStatusLabels: Record<string, string> = {
  pending: 'قيد الانتظار',
  matched: 'مطابقة',
  partially_matched: 'مطابقة جزئية',
  mismatch: 'عدم تطابق',
};

const matchingStatusVariant: Record<string, string> = {
  pending: 'secondary',
  matched: 'success',
  partially_matched: 'warning',
  mismatch: 'destructive',
};

export default function SupplierInvoiceManager() {
  const user = useAppSelector((s) => s.auth.user);
  const canCreate = hasPermission(user?.permissions, PERMISSIONS.PROCUREMENT_CREATE_SUPPLIER_INVOICE);
  const canMatch = hasPermission(user?.permissions, PERMISSIONS.PROCUREMENT_MATCH_INVOICE);
  const canApprove = hasPermission(user?.permissions, PERMISSIONS.PROCUREMENT_APPROVE_INVOICE);
  const canPost = hasPermission(user?.permissions, PERMISSIONS.PROCUREMENT_POST_INVOICE);
  const canCancel = hasPermission(user?.permissions, PERMISSIONS.PROCUREMENT_CANCEL_INVOICE);

  const [rows, setRows] = useState<InvoiceRow[]>([]);
  const [pageState, setPageState] = useState<PaginationState>({ page: 1, pages: 1, total: 0 });
  const [statusFilter, setStatusFilter] = useState('');
  const [matchingFilter, setMatchingFilter] = useState('');
  const [supplierFilter, setSupplierFilter] = useState('');
  const [loading, setLoading] = useState(true);

  const [formOpen, setFormOpen] = useState(false);
  const [suppliers, setSuppliers] = useState<SupplierOption[]>([]);
  const [pos, setPos] = useState<POOption[]>([]);
  const [selectedSupplier, setSelectedSupplier] = useState('');
  const [selectedPO, setSelectedPO] = useState('');
  const [totalAmount, setTotalAmount] = useState('');
  const [subtotal, setSubtotal] = useState('');
  const [taxAmount, setTaxAmount] = useState('');

  const [cancelTarget, setCancelTarget] = useState<InvoiceRow | null>(null);
  const [cancelReason, setCancelReason] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await procurementApi.listSupplierInvoices({
        status: statusFilter || undefined,
        matchingStatus: matchingFilter || undefined,
        supplierId: supplierFilter || undefined,
        page: pageState.page,
        limit: 10,
      });
      const d = res.data as { data?: InvoiceRow[]; pagination?: PaginationState };
      setRows(d.data || []);
      if (d.pagination) setPageState(d.pagination);
    } catch {
      toast.error('تعذر تحميل فواتير الموردين');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, matchingFilter, supplierFilter, pageState.page]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    procurementApi.listSuppliers({ limit: 200 })
      .then((r) => setSuppliers(((r.data as { data?: SupplierOption[] }).data) || []))
      .catch(() => undefined);
    procurementApi.listPOs({ status: 'issued', limit: 200 })
      .then((r) => setPos(((r.data as { data?: POOption[] }).data) || []))
      .catch(() => undefined);
  }, []);

  const submitInvoice = async () => {
    if (!selectedSupplier) return toast.error('اختر المورد');
    if (!totalAmount || Number(totalAmount) < 0) return toast.error('المبلغ الإجمالي مطلوب');
    try {
      await procurementApi.createSupplierInvoice({
        supplierId: selectedSupplier,
        purchaseOrderId: selectedPO || undefined,
        goodsReceiptIds: [],
        totalAmount: Number(totalAmount),
        subtotal: subtotal ? Number(subtotal) : undefined,
        taxAmount: taxAmount ? Number(taxAmount) : undefined,
      });
      toast.success('تم إنشاء فاتورة المورد');
      setFormOpen(false);
      setSelectedSupplier('');
      setSelectedPO('');
      setTotalAmount('');
      setSubtotal('');
      setTaxAmount('');
      void load();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(msg || 'فشل إنشاء فاتورة المورد');
    }
  };

  const matchInvoice = async (row: InvoiceRow) => {
    try {
      await procurementApi.matchSupplierInvoice(row._id);
      toast.success('تمت مطابقة الفاتورة');
      void load();
    } catch {
      toast.error('تعذرت مطابقة الفاتورة');
    }
  };

  const approveInvoice = async (row: InvoiceRow) => {
    try {
      await procurementApi.approveSupplierInvoice(row._id);
      toast.success('تمت الموافقة على الفاتورة');
      void load();
    } catch {
      toast.error('تعذرت الموافقة على الفاتورة');
    }
  };

  const postInvoice = async (row: InvoiceRow) => {
    try {
      await procurementApi.postSupplierInvoice(row._id);
      toast.success('تم نشر الفاتورة');
      void load();
    } catch {
      toast.error('تعذر نشر الفاتورة');
    }
  };

  const cancel = async () => {
    if (!cancelTarget || !cancelReason.trim()) return toast.error('أدخل سبب الإلغاء');
    try {
      await procurementApi.cancelSupplierInvoice(cancelTarget._id, cancelReason.trim());
      toast.success('تم إلغاء الفاتورة');
      setCancelTarget(null);
      setCancelReason('');
      void load();
    } catch {
      toast.error('تعذر إلغاء الفاتورة');
    }
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <CardTitle className="flex items-center gap-2 text-lg"><FileText className="h-5 w-5 text-primary" /> فواتير الموردين</CardTitle>
          {canCreate && (
            <Button onClick={() => setFormOpen(true)} size="sm"><PlusCircle className="h-4 w-4 ml-1" /> فاتورة جديدة</Button>
          )}
        </CardHeader>
        <CardContent>
          <div className="flex flex-col sm:flex-row gap-3 mb-4">
            <Select className="sm:w-44" value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPageState((p) => ({ ...p, page: 1 })); }} options={[{ value: '', label: 'كل الحالات' }, { value: 'draft', label: 'مسودة' }, { value: 'matched', label: 'مطابقة' }, { value: 'partially_matched', label: 'مطابقة جزئية' }, { value: 'mismatch', label: 'عدم تطابق' }, { value: 'approved', label: 'موافقة' }, { value: 'posted', label: 'مُنشرة' }, { value: 'cancelled', label: 'ملغاة' }]} />
            <Select className="sm:w-48" value={matchingFilter} onChange={(e) => { setMatchingFilter(e.target.value); setPageState((p) => ({ ...p, page: 1 })); }} options={[{ value: '', label: 'كل حالات المطابقة' }, { value: 'matched', label: 'مطابقة' }, { value: 'partially_matched', label: 'مطابقة جزئية' }, { value: 'mismatch', label: 'عدم تطابق' }]} />
            <Select className="sm:w-48" value={supplierFilter} onChange={(e) => { setSupplierFilter(e.target.value); setPageState((p) => ({ ...p, page: 1 })); }} options={[{ value: '', label: 'كل الموردين' }, ...suppliers.map((s) => ({ value: s._id, label: s.name }))]} />
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-right text-muted-foreground border-b">
                  <th className="py-2 px-3">رقم الفاتورة</th>
                  <th className="py-2 px-3">المورد</th>
                  <th className="py-2 px-3">أمر الشراء</th>
                  <th className="py-2 px-3">المبلغ</th>
                  <th className="py-2 px-3">المطابقة</th>
                  <th className="py-2 px-3">الحالة</th>
                  <th className="py-2 px-3">إجراءات</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={7} className="py-8 text-center text-muted-foreground">جارٍ التحميل...</td></tr>
                ) : rows.length === 0 ? (
                  <tr><td colSpan={7} className="py-8 text-center text-muted-foreground">لا توجد فواتير</td></tr>
                ) : rows.map((row) => (
                  <tr key={row._id} className="border-b last:border-0 hover:bg-muted/40">
                    <td className="py-2 px-3 font-mono text-xs">{row.invoiceNumber}</td>
                    <td className="py-2 px-3">{row.supplier?.name || '-'}</td>
                    <td className="py-2 px-3 text-xs">{row.purchaseOrder?.poNumber || '-'}</td>
                    <td className="py-2 px-3">{row.totalAmount?.toLocaleString(NUMBER_LOCALE)}</td>
                    <td className="py-2 px-3"><Badge variant={matchingStatusVariant[row.matchingStatus] as 'default' | 'destructive' | 'secondary' | 'success' | 'warning'}>{matchingStatusLabels[row.matchingStatus] || row.matchingStatus}</Badge></td>
                    <td className="py-2 px-3"><Badge variant={statusVariant[row.status] as 'default' | 'destructive' | 'secondary' | 'success' | 'warning'}>{statusLabels[row.status] || row.status}</Badge></td>
                    <td className="py-2 px-3"><RowActions>
                        {row.status === 'draft' && canMatch && (
                          <Button variant="default" size="sm" onClick={() => void matchInvoice(row)}><GitCompare className="h-3.5 w-3.5 ml-1" /> مطابقة</Button>
                        )}
                        {(row.status === 'matched' || row.status === 'partially_matched') && canApprove && (
                          <Button variant="default" size="sm" onClick={() => void approveInvoice(row)}><CheckCircle className="h-3.5 w-3.5 ml-1" /> موافقة</Button>
                        )}
                        {row.status === 'approved' && canPost && (
                          <Button variant="default" size="sm" onClick={() => void postInvoice(row)}><Send className="h-3.5 w-3.5 ml-1" /> نشر</Button>
                        )}
                        {canCancel && !['posted', 'cancelled'].includes(row.status) && (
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
      <Modal isOpen={formOpen} onClose={() => setFormOpen(false)} title="فاتورة مورد جديدة">
        <div className="space-y-3">
          <Select label="المورد *" value={selectedSupplier} onChange={(e) => setSelectedSupplier(e.target.value)} options={[{ value: '', label: '— اختر المورد —' }, ...suppliers.map((s) => ({ value: s._id, label: s.name }))]} />
          <Select label="أمر الشراء" value={selectedPO} onChange={(e) => setSelectedPO(e.target.value)} options={[{ value: '', label: '— اختر أمر الشراء —' }, ...pos.map((p) => ({ value: p._id, label: p.poNumber }))]} />
          <Input label="المبلغ الإجمالي *" type="number" value={totalAmount} onChange={(e) => setTotalAmount(e.target.value)} />
          <Input label="المجموع الفرعي" type="number" value={subtotal} onChange={(e) => setSubtotal(e.target.value)} />
          <Input label="مبلغ الضريبة" type="number" value={taxAmount} onChange={(e) => setTaxAmount(e.target.value)} />
        </div>
        <div className="flex justify-end gap-2 mt-4">
          <Button variant="outline" onClick={() => setFormOpen(false)}>إلغاء</Button>
          <Button onClick={() => void submitInvoice()}>إنشاء الفاتورة</Button>
        </div>
      </Modal>

      {/* Cancel */}
      <Modal isOpen={!!cancelTarget} onClose={() => setCancelTarget(null)} title="إلغاء فاتورة المورد">
        <Input label="سبب الإلغاء *" value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} />
        <div className="flex justify-end gap-2 mt-4">
          <Button variant="outline" onClick={() => setCancelTarget(null)}>إلغاء</Button>
          <Button variant="destructive" onClick={() => void cancel()}>تأكيد الإلغاء</Button>
        </div>
      </Modal>
    </div>
  );
}
