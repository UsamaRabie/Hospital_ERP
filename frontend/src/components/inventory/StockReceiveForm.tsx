'use client';

import { useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { inventoryApi } from '@/lib/api';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';
import { useAppSelector } from '@/hooks/redux';
import toast from 'react-hot-toast';
import { PackagePlus, CheckCircle } from 'lucide-react';

interface SelectOption {
  value: string;
  label: string;
}

export default function StockReceiveForm({ onSuccess }: { onSuccess?: () => void }) {
  const user = useAppSelector((s) => s.auth.user);
  const canReceive = hasPermission(user?.permissions, PERMISSIONS.INVENTORY_RECEIVE);

  const [itemOptions, setItemOptions] = useState<SelectOption[]>([]);
  const [warehouseOptions, setWarehouseOptions] = useState<SelectOption[]>([]);
  const [loadingItems, setLoadingItems] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const [form, setForm] = useState({
    item: '',
    warehouse: '',
    batchNumber: '',
    expiryDate: '',
    quantity: '',
    unitCost: '',
    reason: '',
  });

  useEffect(() => {
    setLoadingItems(true);
    inventoryApi.getStock({ limit: 500 })
      .then((r) => {
        const d = r.data as { stock?: Array<{ item?: { _id: string; name: string; code: string }; warehouse?: { _id: string; name: string; code: string } }> };
        const iMap = new Map<string, SelectOption>();
        const wMap = new Map<string, SelectOption>();
        (d.stock || []).forEach((s) => {
          if (s.item && !iMap.has(s.item._id)) iMap.set(s.item._id, { value: s.item._id, label: `${s.item.name} (${s.item.code})` });
          if (s.warehouse && !wMap.has(s.warehouse._id)) wMap.set(s.warehouse._id, { value: s.warehouse._id, label: `${s.warehouse.name} (${s.warehouse.code})` });
        });
        setItemOptions(Array.from(iMap.values()));
        setWarehouseOptions(Array.from(wMap.values()));
      })
      .catch(() => toast.error('تعذر تحميل بيانات الأصناف'))
      .finally(() => setLoadingItems(false));
  }, []);

  const handleSubmit = async () => {
    if (!form.item || !form.warehouse || !form.quantity) {
      return toast.error('الصنف والمخزون والكمية مطلوبة');
    }
    const qty = Number(form.quantity);
    if (isNaN(qty) || qty <= 0) return toast.error('الكمية يجب أن تكون أكبر من صفر');

    setSubmitting(true);
    try {
      await inventoryApi.receive({
        itemId: form.item,
        warehouseId: form.warehouse,
        batchNumber: form.batchNumber || undefined,
        expiryDate: form.expiryDate || undefined,
        quantity: qty,
        unitCost: form.unitCost ? Number(form.unitCost) : undefined,
        reason: form.reason || undefined,
      });
      toast.success('تم استلام المخزون بنجاح');
      setForm({ item: '', warehouse: '', batchNumber: '', expiryDate: '', quantity: '', unitCost: '', reason: '' });
      onSuccess?.();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(msg || 'فشل استلام المخزون');
    } finally {
      setSubmitting(false);
    }
  };

  if (!canReceive) {
    return (
      <Card>
        <CardContent className="py-8 text-center text-muted-foreground">لا تملك صلاحية استلام المخزون</CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-lg">
          <PackagePlus className="h-5 w-5 text-primary" /> استلام مخزون
        </CardTitle>
        <p className="text-sm text-muted-foreground">تسجيل استلام أصناف جديدة إلى المخزون</p>
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Select
            label="الصنف *"
            value={form.item}
            onChange={(e) => setForm({ ...form, item: e.target.value })}
            options={[{ value: '', label: loadingItems ? 'جارٍ التحميل...' : '— اختر الصنف —' }, ...itemOptions]}
          />
          <Select
            label="المخزن *"
            value={form.warehouse}
            onChange={(e) => setForm({ ...form, warehouse: e.target.value })}
            options={[{ value: '', label: '— اختر المخزن —' }, ...warehouseOptions]}
          />
          <Input
            label="رقم التشغيلة"
            value={form.batchNumber}
            onChange={(e) => setForm({ ...form, batchNumber: e.target.value })}
          />
          <Input
            label="تاريخ الانتهاء"
            type="date"
            value={form.expiryDate}
            onChange={(e) => setForm({ ...form, expiryDate: e.target.value })}
          />
          <Input
            label="الكمية *"
            type="number"
            value={form.quantity}
            onChange={(e) => setForm({ ...form, quantity: e.target.value })}
            placeholder="أدخل الكمية"
          />
          <Input
            label="تكلفة الوحدة"
            type="number"
            value={form.unitCost}
            onChange={(e) => setForm({ ...form, unitCost: e.target.value })}
            placeholder="اختياري"
          />
          <div className="sm:col-span-2">
            <Input
              label="السبب / ملاحظات"
              value={form.reason}
              onChange={(e) => setForm({ ...form, reason: e.target.value })}
              placeholder="سبب الاستلام (اختياري)"
            />
          </div>
        </div>
        <div className="flex justify-between items-center mt-4">
          <p className="text-xs text-muted-foreground">جميع الحقول المطلوبة محددة بعلامة *</p>
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => setForm({ item: '', warehouse: '', batchNumber: '', expiryDate: '', quantity: '', unitCost: '', reason: '' })}>
              مسح النموذج
            </Button>
            <Button onClick={() => void handleSubmit()} disabled={submitting}>
              {submitting ? 'جارٍ الحفظ...' : <><CheckCircle className="h-4 w-4 ml-1" /> تأكيد الاستلام</>}
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
