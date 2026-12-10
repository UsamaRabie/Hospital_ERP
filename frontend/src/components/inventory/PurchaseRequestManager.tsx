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
import { ClipboardList, PlusCircle, Search, Send, CheckCircle, XCircle, Trash2 } from 'lucide-react';

interface PRRow {
  _id: string;
  requestNumber: string;
  date: string;
  status: string;
  total: number;
  requestedBy?: { name?: string };
  items?: Array<{ item?: string; quantity?: number; unitCost?: number }>;
}

interface PRItem {
  itemName: string;
  quantity: string;
  unitCost: string;
  urgency: string;
}

const statusLabels: Record<string, string> = {
  draft: 'مسودة', submitted: 'مقدمة', approved: 'موافق عليها', rejected: 'مرفوضة',
};

const statusVariant: Record<string, string> = {
  draft: 'secondary', submitted: 'default', approved: 'default', rejected: 'destructive',
};

const urgencyOptions = [
  { value: 'normal', label: 'عادي' },
  { value: 'urgent', label: 'عاجل' },
  { value: 'critical', label: 'حرج' },
];

export default function PurchaseRequestManager() {
  const user = useAppSelector((s) => s.auth.user);
  const canCreate = hasPermission(user?.permissions, PERMISSIONS.PROCUREMENT_CREATE_REQUEST);
  const canApprove = hasPermission(user?.permissions, PERMISSIONS.PROCUREMENT_APPROVE_REQUEST);

  const [rows, setRows] = useState<PRRow[]>([]);
  const [pageState, setPageState] = useState<PaginationState>({ page: 1, pages: 1, total: 0 });
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);

  const [formOpen, setFormOpen] = useState(false);
  const [items, setItems] = useState<PRItem[]>([{ itemName: '', quantity: '', unitCost: '', urgency: 'normal' }]);

  const [rejectTarget, setRejectTarget] = useState<PRRow | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await procurementApi.listPRs({ search: search || undefined, status: statusFilter || undefined, page: pageState.page, limit: 10 });
      const d = res.data as { requests?: PRRow[]; pagination?: PaginationState };
      setRows(d.requests || []);
      if (d.pagination) setPageState(d.pagination);
    } catch {
      toast.error('تعذر تحميل طلبات الشراء');
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, pageState.page]);

  useEffect(() => { void load(); }, [load]);

  const updateItem = (i: number, field: keyof PRItem, val: string) => {
    setItems((prev) => prev.map((it, idx) => (idx === i ? { ...it, [field]: val } : it)));
  };
  const addItem = () => setItems((prev) => [...prev, { itemName: '', quantity: '', unitCost: '', urgency: 'normal' }]);
  const removeItem = (i: number) => setItems((prev) => prev.filter((_, idx) => idx !== i));

  const submitPR = async () => {
    const valid = items.filter((it) => it.itemName.trim() && it.quantity);
    if (valid.length === 0) return toast.error('أضف صنفاً واحداً على الأقل');
    try {
      await procurementApi.createPR({
        items: valid.map((it) => ({ itemName: it.itemName, quantity: Number(it.quantity), unitCost: Number(it.unitCost) || 0, urgency: it.urgency })),
      });
      toast.success('تم إنشاء طلب الشراء');
      setFormOpen(false);
      setItems([{ itemName: '', quantity: '', unitCost: '', urgency: 'normal' }]);
      void load();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(msg || 'فشل إنشاء الطلب');
    }
  };

  const submitForApproval = async (pr: PRRow) => {
    try {
      await procurementApi.submitPR(pr._id);
      toast.success('تم تقديم الطلب للموافقة');
      void load();
    } catch {
      toast.error('تعذر تقديم الطلب');
    }
  };

  const approve = async (pr: PRRow) => {
    try {
      await procurementApi.approvePR(pr._id);
      toast.success('تمت الموافقة على الطلب');
      void load();
    } catch {
      toast.error('تعذر الموافقة على الطلب');
    }
  };

  const reject = async () => {
    if (!rejectTarget || !rejectReason.trim()) return toast.error('أدخل سبب الرفض');
    try {
      await procurementApi.rejectPR(rejectTarget._id, rejectReason.trim());
      toast.success('تم رفض الطلب');
      setRejectTarget(null);
      setRejectReason('');
      void load();
    } catch {
      toast.error('تعذر رفض الطلب');
    }
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <CardTitle className="flex items-center gap-2 text-lg"><ClipboardList className="h-5 w-5 text-primary" /> طلبات الشراء</CardTitle>
          {canCreate && (
            <Button onClick={() => setFormOpen(true)} size="sm"><PlusCircle className="h-4 w-4 ml-1" /> طلب جديد</Button>
          )}
        </CardHeader>
        <CardContent>
          <div className="flex flex-col sm:flex-row gap-3 mb-4">
            <div className="relative flex-1">
              <Search className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input placeholder="بحث برقم الطلب..." value={search} onChange={(e) => { setSearch(e.target.value); setPageState((p) => ({ ...p, page: 1 })); }} className="pr-9" />
            </div>
            <Select className="sm:w-48" value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPageState((p) => ({ ...p, page: 1 })); }} options={[{ value: '', label: 'كل الحالات' }, { value: 'draft', label: 'مسودة' }, { value: 'submitted', label: 'مقدمة' }, { value: 'approved', label: 'موافق عليها' }, { value: 'rejected', label: 'مرفوضة' }]} />
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-right text-muted-foreground border-b">
                  <th className="py-2 px-3">رقم الطلب</th>
                  <th className="py-2 px-3">التاريخ</th>
                  <th className="py-2 px-3">العناصر</th>
                  <th className="py-2 px-3">المبلغ</th>
                  <th className="py-2 px-3">مقدم الطلب</th>
                  <th className="py-2 px-3">الحالة</th>
                  <th className="py-2 px-3">إجراءات</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={7} className="py-8 text-center text-muted-foreground">جارٍ التحميل...</td></tr>
                ) : rows.length === 0 ? (
                  <tr><td colSpan={7} className="py-8 text-center text-muted-foreground">لا توجد طلبات</td></tr>
                ) : rows.map((row) => (
                  <tr key={row._id} className="border-b last:border-0 hover:bg-muted/40">
                    <td className="py-2 px-3 font-mono text-xs">{row.requestNumber}</td>
                    <td className="py-2 px-3 text-xs">{new Date(row.date).toLocaleDateString(DATE_LOCALE)}</td>
                    <td className="py-2 px-3">{row.items?.length || 0}</td>
                    <td className="py-2 px-3">{row.total?.toLocaleString(NUMBER_LOCALE)}</td>
                    <td className="py-2 px-3">{row.requestedBy?.name || '-'}</td>
                    <td className="py-2 px-3"><Badge variant={statusVariant[row.status] as 'default' | 'destructive' | 'secondary'}>{statusLabels[row.status] || row.status}</Badge></td>
                    <td className="py-2 px-3"><RowActions>
                        {row.status === 'draft' && canCreate && (
                          <Button variant="outline" size="sm" onClick={() => void submitForApproval(row)}><Send className="h-3.5 w-3.5 ml-1" /> تقديم</Button>
                        )}
                        {row.status === 'submitted' && canApprove && (
                          <>
                            <Button variant="default" size="sm" onClick={() => void approve(row)}><CheckCircle className="h-3.5 w-3.5 ml-1" /> موافقة</Button>
                            <Button variant="destructive" size="sm" onClick={() => setRejectTarget(row)}><XCircle className="h-3.5 w-3.5 ml-1" /> رفض</Button>
                          </>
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

      {/* Create PR */}
      <Modal isOpen={formOpen} onClose={() => setFormOpen(false)} title="طلب شراء جديد">
        <div className="space-y-3 max-h-[60vh] overflow-y-auto">
          {items.map((item, i) => (
            <div key={i} className="grid grid-cols-1 sm:grid-cols-4 gap-2 items-end">
              <Input label="اسم الصنف *" value={item.itemName} onChange={(e) => updateItem(i, 'itemName', e.target.value)} />
              <Input label="الكمية *" type="number" value={item.quantity} onChange={(e) => updateItem(i, 'quantity', e.target.value)} />
              <Input label="تكلفة الوحدة" type="number" value={item.unitCost} onChange={(e) => updateItem(i, 'unitCost', e.target.value)} />
              <div className="flex items-end gap-1">
                <Select className="flex-1" label="الاستعجال" value={item.urgency} onChange={(e) => updateItem(i, 'urgency', e.target.value)} options={urgencyOptions} />
                {items.length > 1 && <Button variant="ghost" size="sm" className="text-destructive" onClick={() => removeItem(i)}><Trash2 className="h-4 w-4" /></Button>}
              </div>
            </div>
          ))}
          <Button variant="outline" size="sm" onClick={addItem}><PlusCircle className="h-4 w-4 ml-1" /> إضافة صنف</Button>
        </div>
        <div className="flex justify-end gap-2 mt-4">
          <Button variant="outline" onClick={() => setFormOpen(false)}>إلغاء</Button>
          <Button onClick={() => void submitPR()}>إنشاء الطلب</Button>
        </div>
      </Modal>

      {/* Reject Modal */}
      <Modal isOpen={!!rejectTarget} onClose={() => setRejectTarget(null)} title="رفض طلب الشراء">
        <Input label="سبب الرفض *" value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} />
        <div className="flex justify-end gap-2 mt-4">
          <Button variant="outline" onClick={() => setRejectTarget(null)}>إلغاء</Button>
          <Button variant="destructive" onClick={() => void reject()}>رفض</Button>
        </div>
      </Modal>
    </div>
  );
}
