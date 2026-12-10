'use client';
import RowActions from '@/components/shared/RowActions';
import { DATE_LOCALE } from '@/lib/format';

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
import { Star, PlusCircle } from 'lucide-react';

interface EvaluationRow {
  _id: string;
  evaluationNumber: string;
  evaluationDate: string;
  qualityScore: number;
  deliveryScore: number;
  priceScore: number;
  serviceScore: number;
  complianceScore: number;
  overallScore: number;
  comments?: string;
  supplier?: { _id?: string; name?: string };
}

interface SupplierOption { _id: string; name: string; }

const scoreLabels: Record<string, string> = {
  qualityScore: 'الجودة',
  deliveryScore: 'التسليم',
  priceScore: 'السعر',
  serviceScore: 'الخدمة',
  complianceScore: 'الامتثال',
};

export default function EvaluationManager() {
  const user = useAppSelector((s) => s.auth.user);
  const canEvaluate = hasPermission(user?.permissions, PERMISSIONS.PROCUREMENT_EVALUATE_SUPPLIER);

  const [rows, setRows] = useState<EvaluationRow[]>([]);
  const [pageState, setPageState] = useState<PaginationState>({ page: 1, pages: 1, total: 0 });
  const [supplierFilter, setSupplierFilter] = useState('');
  const [loading, setLoading] = useState(true);

  const [formOpen, setFormOpen] = useState(false);
  const [suppliers, setSuppliers] = useState<SupplierOption[]>([]);
  const [form, setForm] = useState({
    supplierId: '',
    qualityScore: '',
    deliveryScore: '',
    priceScore: '',
    serviceScore: '',
    complianceScore: '',
    comments: '',
  });

  const [detail, setDetail] = useState<EvaluationRow | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await procurementApi.listEvaluations({
        supplierId: supplierFilter || undefined,
        page: pageState.page,
        limit: 10,
      });
      const d = res.data as { data?: EvaluationRow[]; pagination?: PaginationState };
      setRows(d.data || []);
      if (d.pagination) setPageState(d.pagination);
    } catch {
      toast.error('تعذر تحميل تقييمات الموردين');
    } finally {
      setLoading(false);
    }
  }, [supplierFilter, pageState.page]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    procurementApi.listSuppliers({ limit: 200 })
      .then((r) => setSuppliers(((r.data as { data?: SupplierOption[] }).data) || []))
      .catch(() => undefined);
  }, []);

  const submitForm = async () => {
    if (!form.supplierId) return toast.error('اختر المورد');
    const nums = ['qualityScore', 'deliveryScore', 'priceScore', 'serviceScore', 'complianceScore'] as const;
    for (const key of nums) {
      const val = Number(form[key]);
      if (isNaN(val) || val < 0 || val > 100) return toast.error(`درجة ${scoreLabels[key]} يجب أن تكون بين 0 و 100`);
    }
    try {
      await procurementApi.createEvaluation({
        supplierId: form.supplierId,
        qualityScore: Number(form.qualityScore),
        deliveryScore: Number(form.deliveryScore),
        priceScore: Number(form.priceScore),
        serviceScore: Number(form.serviceScore),
        complianceScore: Number(form.complianceScore),
        comments: form.comments || undefined,
      });
      toast.success('تم إنشاء التقييم');
      setFormOpen(false);
      setForm({ supplierId: '', qualityScore: '', deliveryScore: '', priceScore: '', serviceScore: '', complianceScore: '', comments: '' });
      void load();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(msg || 'فشل إنشاء التقييم');
    }
  };

  const scoreColor = (score: number) => {
    if (score >= 80) return 'text-green-600';
    if (score >= 60) return 'text-yellow-600';
    return 'text-red-600';
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <CardTitle className="flex items-center gap-2 text-lg"><Star className="h-5 w-5 text-primary" /> تقييم الموردين</CardTitle>
          {canEvaluate && (
            <Button onClick={() => setFormOpen(true)} size="sm"><PlusCircle className="h-4 w-4 ml-1" /> تقييم جديد</Button>
          )}
        </CardHeader>
        <CardContent>
          <div className="flex flex-col sm:flex-row gap-3 mb-4">
            <Select className="sm:w-56" value={supplierFilter} onChange={(e) => { setSupplierFilter(e.target.value); setPageState((p) => ({ ...p, page: 1 })); }} options={[{ value: '', label: 'كل الموردين' }, ...suppliers.map((s) => ({ value: s._id, label: s.name }))]} />
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-right text-muted-foreground border-b">
                  <th className="py-2 px-3">الرقم</th>
                  <th className="py-2 px-3">المورد</th>
                  <th className="py-2 px-3">التاريخ</th>
                  <th className="py-2 px-3">الجودة</th>
                  <th className="py-2 px-3">التسليم</th>
                  <th className="py-2 px-3">السعر</th>
                  <th className="py-2 px-3">الخدمة</th>
                  <th className="py-2 px-3">الامتثال</th>
                  <th className="py-2 px-3">الإجمالي</th>
                  <th className="py-2 px-3">إجراءات</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={10} className="py-8 text-center text-muted-foreground">جارٍ التحميل...</td></tr>
                ) : rows.length === 0 ? (
                  <tr><td colSpan={10} className="py-8 text-center text-muted-foreground">لا توجد تقييمات</td></tr>
                ) : rows.map((row) => (
                  <tr key={row._id} className="border-b last:border-0 hover:bg-muted/40">
                    <td className="py-2 px-3 font-mono text-xs">{row.evaluationNumber}</td>
                    <td className="py-2 px-3">{row.supplier?.name || '-'}</td>
                    <td className="py-2 px-3 text-xs">{new Date(row.evaluationDate).toLocaleDateString(DATE_LOCALE)}</td>
                    <td className="py-2 px-3">{row.qualityScore}</td>
                    <td className="py-2 px-3">{row.deliveryScore}</td>
                    <td className="py-2 px-3">{row.priceScore}</td>
                    <td className="py-2 px-3">{row.serviceScore}</td>
                    <td className="py-2 px-3">{row.complianceScore}</td>
                    <td className="py-2 px-3"><Badge variant="outline" className={scoreColor(row.overallScore)}>{row.overallScore}</Badge></td>
                    <td className="py-2 px-3"><RowActions>
                      <Button variant="outline" size="sm" onClick={() => setDetail(row)}>عرض</Button>
                    </RowActions></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination {...pageState} onChange={(page) => setPageState((p) => ({ ...p, page }))} />
        </CardContent>
      </Card>

      {/* Create */}
      <Modal isOpen={formOpen} onClose={() => setFormOpen(false)} title="تقييم مورد جديد">
        <div className="space-y-3">
          <Select label="المورد *" value={form.supplierId} onChange={(e) => setForm({ ...form, supplierId: e.target.value })} options={[{ value: '', label: '— اختر المورد —' }, ...suppliers.map((s) => ({ value: s._id, label: s.name }))]} />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input label="درجة الجودة (0-100) *" type="number" value={form.qualityScore} onChange={(e) => setForm({ ...form, qualityScore: e.target.value })} />
            <Input label="درجة التسليم (0-100) *" type="number" value={form.deliveryScore} onChange={(e) => setForm({ ...form, deliveryScore: e.target.value })} />
            <Input label="درجة السعر (0-100) *" type="number" value={form.priceScore} onChange={(e) => setForm({ ...form, priceScore: e.target.value })} />
            <Input label="درجة الخدمة (0-100) *" type="number" value={form.serviceScore} onChange={(e) => setForm({ ...form, serviceScore: e.target.value })} />
            <Input label="درجة الامتثال (0-100) *" type="number" value={form.complianceScore} onChange={(e) => setForm({ ...form, complianceScore: e.target.value })} />
          </div>
          <Input label="ملاحظات" value={form.comments} onChange={(e) => setForm({ ...form, comments: e.target.value })} />
        </div>
        <div className="flex justify-end gap-2 mt-4">
          <Button variant="outline" onClick={() => setFormOpen(false)}>إلغاء</Button>
          <Button onClick={() => void submitForm()}>إنشاء التقييم</Button>
        </div>
      </Modal>

      {/* Detail */}
      <Modal isOpen={!!detail} onClose={() => setDetail(null)} title={`تفاصيل التقييم - ${detail?.supplier?.name ?? ''}`}>
        {detail && (
          <div className="space-y-4">
            <div className="text-center">
              <p className="text-muted-foreground text-sm">الدرجة الإجمالية</p>
              <p className={`text-4xl font-bold ${scoreColor(detail.overallScore)}`}>{detail.overallScore}</p>
              <p className="text-xs text-muted-foreground mt-1">{detail.evaluationNumber} — {new Date(detail.evaluationDate).toLocaleDateString(DATE_LOCALE)}</p>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-center text-sm">
              <div className="rounded-lg border p-3"><p className="text-muted-foreground">الجودة</p><p className="text-lg font-bold">{detail.qualityScore}</p></div>
              <div className="rounded-lg border p-3"><p className="text-muted-foreground">التسليم</p><p className="text-lg font-bold">{detail.deliveryScore}</p></div>
              <div className="rounded-lg border p-3"><p className="text-muted-foreground">السعر</p><p className="text-lg font-bold">{detail.priceScore}</p></div>
              <div className="rounded-lg border p-3"><p className="text-muted-foreground">الخدمة</p><p className="text-lg font-bold">{detail.serviceScore}</p></div>
              <div className="rounded-lg border p-3"><p className="text-muted-foreground">الامتثال</p><p className="text-lg font-bold">{detail.complianceScore}</p></div>
            </div>
            {detail.comments && (
              <div className="rounded-lg border p-3 text-sm">
                <p className="text-muted-foreground mb-1">ملاحظات</p>
                <p>{detail.comments}</p>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
