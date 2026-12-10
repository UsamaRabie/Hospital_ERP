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
import { Building2, PlusCircle, Search, Star, ShieldCheck, ShieldOff, BarChart3 } from 'lucide-react';

interface SupplierRow {
  _id: string;
  code: string;
  name: string;
  contactPerson: string;
  email: string;
  phone: string;
  rating: number;
  isActive: boolean;
  address?: string;
  gstNumber?: string;
  paymentTerms?: string;
}

interface PerformanceData {
  totalOrders: number;
  onTimeDeliveries: number;
  averageDeliveryDays: number;
  totalValue: number;
  defectRate: number;
}

const emptyForm = { name: '', contactPerson: '', email: '', phone: '', address: '', gstNumber: '', paymentTerms: '', rating: '3' };

export default function SupplierManager() {
  const user = useAppSelector((s) => s.auth.user);
  const canManage = hasPermission(user?.permissions, PERMISSIONS.SUPPLIER_MANAGE);

  const [rows, setRows] = useState<SupplierRow[]>([]);
  const [pageState, setPageState] = useState<PaginationState>({ page: 1, pages: 1, total: 0 });
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<SupplierRow | null>(null);
  const [form, setForm] = useState(emptyForm);

  const [perfSupplier, setPerfSupplier] = useState<SupplierRow | null>(null);
  const [perfData, setPerfData] = useState<PerformanceData | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await procurementApi.listSuppliers({ search: search || undefined, page: pageState.page, limit: 10 });
      const d = res.data as { suppliers?: SupplierRow[]; pagination?: PaginationState };
      setRows(d.suppliers || []);
      if (d.pagination) setPageState(d.pagination);
    } catch {
      toast.error('تعذر تحميل قائمة الموردين');
    } finally {
      setLoading(false);
    }
  }, [search, pageState.page]);

  useEffect(() => { void load(); }, [load]);

  const openCreate = () => { setEditing(null); setForm(emptyForm); setFormOpen(true); };
  const openEdit = (s: SupplierRow) => {
    setEditing(s);
    setForm({ name: s.name, contactPerson: s.contactPerson, email: s.email, phone: s.phone, address: s.address || '', gstNumber: s.gstNumber || '', paymentTerms: s.paymentTerms || '', rating: String(s.rating) });
    setFormOpen(true);
  };

  const submitForm = async () => {
    if (!form.name.trim()) return toast.error('اسم المورد مطلوب');
    const payload = { ...form, rating: Number(form.rating) };
    try {
      if (editing) {
        await procurementApi.updateSupplier(editing._id, payload);
        toast.success('تم تحديث المورد');
      } else {
        await procurementApi.createSupplier(payload);
        toast.success('تم إنشاء المورد');
      }
      setFormOpen(false);
      setForm(emptyForm);
      setEditing(null);
      void load();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(msg || 'فشل حفظ المورد');
    }
  };

  const toggleActive = async (s: SupplierRow) => {
    try {
      await procurementApi.toggleSupplierActive(s._id, !s.isActive);
      toast.success(s.isActive ? 'تم تعطيل المورد' : 'تم تنشيط المورد');
      void load();
    } catch {
      toast.error('تعذر تغيير حالة المورد');
    }
  };

  const openPerformance = async (s: SupplierRow) => {
    setPerfSupplier(s);
    setPerfData(null);
    try {
      const res = await procurementApi.getSupplierPerformance(s._id);
      setPerfData(res.data as PerformanceData);
    } catch {
      toast.error('تعذر تحميل أداء المورد');
    }
  };

  const renderStars = (rating: number) => (
    <span className="inline-flex gap-0.5">
      {[1, 2, 3, 4, 5].map((i) => (
        <Star key={i} className={`h-3.5 w-3.5 ${i <= rating ? 'fill-yellow-400 text-yellow-400' : 'text-muted-foreground'}`} />
      ))}
    </span>
  );

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <CardTitle className="flex items-center gap-2 text-lg"><Building2 className="h-5 w-5 text-primary" /> إدارة الموردين</CardTitle>
          {canManage && (
            <Button onClick={openCreate} size="sm"><PlusCircle className="h-4 w-4 ml-1" /> مورد جديد</Button>
          )}
        </CardHeader>
        <CardContent>
          <div className="flex flex-col sm:flex-row gap-3 mb-4">
            <div className="relative flex-1">
              <Search className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input placeholder="بحث بالاسم أو البريد..." value={search} onChange={(e) => { setSearch(e.target.value); setPageState((p) => ({ ...p, page: 1 })); }} className="pr-9" />
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-right text-muted-foreground border-b">
                  <th className="py-2 px-3">الكود</th>
                  <th className="py-2 px-3">اسم المورد</th>
                  <th className="py-2 px-3">جهة الاتصال</th>
                  <th className="py-2 px-3">البريد / الهاتف</th>
                  <th className="py-2 px-3">التقييم</th>
                  <th className="py-2 px-3">الحالة</th>
                  <th className="py-2 px-3">إجراءات</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={7} className="py-8 text-center text-muted-foreground">جارٍ التحميل...</td></tr>
                ) : rows.length === 0 ? (
                  <tr><td colSpan={7} className="py-8 text-center text-muted-foreground">لا يوجد موردون</td></tr>
                ) : rows.map((row) => (
                  <tr key={row._id} className="border-b last:border-0 hover:bg-muted/40">
                    <td className="py-2 px-3 font-mono text-xs">{row.code}</td>
                    <td className="py-2 px-3">{row.name}</td>
                    <td className="py-2 px-3">{row.contactPerson || '-'}</td>
                    <td className="py-2 px-3 text-xs">{row.email}{row.phone ? <span className="block">{row.phone}</span> : null}</td>
                    <td className="py-2 px-3">{renderStars(row.rating)}</td>
                    <td className="py-2 px-3"><Badge variant={row.isActive ? 'default' : 'destructive'}>{row.isActive ? 'نشط' : 'معطل'}</Badge></td>
                    <td className="py-2 px-3"><RowActions>
                        {canManage && <Button variant="outline" size="sm" onClick={() => openEdit(row)}>تعديل</Button>}
                        {canManage && (
                          <Button variant={row.isActive ? 'destructive' : 'outline'} size="sm" onClick={() => void toggleActive(row)}>
                            {row.isActive ? <ShieldOff className="h-3.5 w-3.5 ml-1" /> : <ShieldCheck className="h-3.5 w-3.5 ml-1" />}
                            {row.isActive ? 'تعطيل' : 'تنشيط'}
                          </Button>
                        )}
                        <Button variant="outline" size="sm" onClick={() => void openPerformance(row)}><BarChart3 className="h-3.5 w-3.5 ml-1" /> أداء</Button>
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

      {/* Create / Edit */}
      <Modal isOpen={formOpen} onClose={() => setFormOpen(false)} title={editing ? 'تعديل المورد' : 'إضافة مورد جديد'}>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Input label="اسم المورد *" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <Input label="جهة الاتصال" value={form.contactPerson} onChange={(e) => setForm({ ...form, contactPerson: e.target.value })} />
          <Input label="البريد الإلكتروني" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          <Input label="الهاتف" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          <Input label="العنوان" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
          <Input label="رقم الضريبة" value={form.gstNumber} onChange={(e) => setForm({ ...form, gstNumber: e.target.value })} />
          <Input label="شروط الدفع" value={form.paymentTerms} onChange={(e) => setForm({ ...form, paymentTerms: e.target.value })} />
          <Select label="التقييم" value={form.rating} onChange={(e) => setForm({ ...form, rating: e.target.value })} options={[{ value: '1', label: '1 نجمة' }, { value: '2', label: '2 نجمة' }, { value: '3', label: '3 نجمة' }, { value: '4', label: '4 نجمة' }, { value: '5', label: '5 نجمة' }]} />
        </div>
        <div className="flex justify-end gap-2 mt-4">
          <Button variant="outline" onClick={() => setFormOpen(false)}>إلغاء</Button>
          <Button onClick={() => void submitForm()}>حفظ</Button>
        </div>
      </Modal>

      {/* Performance */}
      <Modal isOpen={!!perfSupplier} onClose={() => setPerfSupplier(null)} title={`أداء المورد - ${perfSupplier?.name ?? ''}`}>
        {perfData ? (
          <div className="grid grid-cols-2 gap-4 text-sm">
            <div className="rounded-lg border p-3 text-center"><p className="text-muted-foreground">إجمالي الطلبات</p><p className="text-xl font-bold">{perfData.totalOrders}</p></div>
            <div className="rounded-lg border p-3 text-center"><p className="text-muted-foreground">التوصيل في الوقت</p><p className="text-xl font-bold">{perfData.onTimeDeliveries}</p></div>
            <div className="rounded-lg border p-3 text-center"><p className="text-muted-foreground">متوسط أيام التوصيل</p><p className="text-xl font-bold">{perfData.averageDeliveryDays}</p></div>
            <div className="rounded-lg border p-3 text-center"><p className="text-muted-foreground">القيمة الإجمالية</p><p className="text-xl font-bold">{perfData.totalValue.toLocaleString(NUMBER_LOCALE)}</p></div>
            <div className="rounded-lg border p-3 text-center col-span-2"><p className="text-muted-foreground">نسبة العيوب</p><p className="text-xl font-bold">{perfData.defectRate}%</p></div>
          </div>
        ) : (
          <p className="text-center text-muted-foreground py-4">جارٍ التحميل...</p>
        )}
      </Modal>
    </div>
  );
}
