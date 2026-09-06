'use client';

import { useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Modal } from '@/components/ui/modal';
import { inventoryApi } from '@/lib/api';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';
import { useAppSelector } from '@/hooks/redux';
import toast from 'react-hot-toast';
import { ArrowDownCircle, ArrowUpCircle, Settings } from 'lucide-react';

interface SelectOption {
  value: string;
  label: string;
}

export default function StockAdjustForm({ onSuccess }: { onSuccess?: () => void }) {
  const user = useAppSelector((s) => s.auth.user);
  const canAdjust = hasPermission(user?.permissions, PERMISSIONS.INVENTORY_ADJUST);

  const [direction, setDirection] = useState<'in' | 'out'>('in');
  const [itemOptions, setItemOptions] = useState<SelectOption[]>([]);
  const [warehouseOptions, setWarehouseOptions] = useState<SelectOption[]>([]);
  const [loadingItems, setLoadingItems] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const [form, setForm] = useState({
    item: '',
    warehouse: '',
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

  const doSubmit = async () => {
    if (!form.item || !form.warehouse || !form.quantity) {
      return toast.error('الصنف والمخزون والكمية مطلوبة');
    }
    if (!form.reason.trim()) {
      return toast.error('السبب مطلوب لتسجيل التعديل');
    }
    const qty = Number(form.quantity);
    if (isNaN(qty) || qty <= 0) return toast.error('الكمية يجب أن تكون أكبر من صفر');

    setSubmitting(true);
    try {
      await inventoryApi.adjust({
        itemId: form.item,
        warehouseId: form.warehouse,
        direction,
        quantity: qty,
        unitCost: form.unitCost ? Number(form.unitCost) : undefined,
        reason: form.reason.trim(),
      });
      toast.success(direction === 'in' ? 'تم تسجيل الإضافة' : 'تم تسجيل الخصم');
      setForm({ item: '', warehouse: '', quantity: '', unitCost: '', reason: '' });
      setConfirmOpen(false);
      onSuccess?.();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(msg || 'فشل تعديل المخزون');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = () => {
    if (!form.item || !form.warehouse || !form.quantity || !form.reason.trim()) {
      if (!form.reason.trim()) return toast.error('السبب مطلوب لتسجيل التعديل');
      return toast.error('الصنف والمخزون والكمية مطلوبة');
    }
    if (direction === 'out') {
      setConfirmOpen(true);
    } else {
      void doSubmit();
    }
  };

  if (!canAdjust) {
    return (
      <Card>
        <CardContent className="py-8 text-center text-muted-foreground">لا تملك صلاحية تعديل المخزون</CardContent>
      </Card>
    );
  }

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <Settings className="h-5 w-5 text-primary" /> تعديل المخزون
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex gap-2 mb-4">
            <Button
              variant={direction === 'in' ? 'default' : 'outline'}
              size="sm"
              onClick={() => setDirection('in')}
            >
              <ArrowDownCircle className="h-4 w-4 ml-1" /> إضافة للمخزون
            </Button>
            <Button
              variant={direction === 'out' ? 'destructive' : 'outline'}
              size="sm"
              onClick={() => setDirection('out')}
            >
              <ArrowUpCircle className="h-4 w-4 ml-1" /> خصم من المخزون
            </Button>
          </div>

          <Badge variant={direction === 'in' ? 'success' : 'destructive'} className="mb-4">
            {direction === 'in' ? 'عملية إضافة' : 'عملية خصم'}
          </Badge>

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
                label="السبب *"
                value={form.reason}
                onChange={(e) => setForm({ ...form, reason: e.target.value })}
                placeholder="سبب التعديل (إلزامي)"
              />
            </div>
          </div>
          <div className="flex justify-end mt-4">
            <Button onClick={() => void handleSubmit()} disabled={submitting}>
              {submitting ? 'جارٍ الحفظ...' : 'تأكيد التعديل'}
            </Button>
          </div>
        </CardContent>
      </Card>

      <Modal isOpen={confirmOpen} onClose={() => setConfirmOpen(false)} title="تأكيد خصم المخزون" size="sm">
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">
            أنت على وشك خصم <span className="font-semibold text-foreground">{form.quantity}</span> وحدة من المخزون.
            هذا الإجراء لا يمكن التراجع عنه.
          </p>
          <p className="text-sm"><span className="font-medium">السبب:</span> {form.reason}</p>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setConfirmOpen(false)}>إلغاء</Button>
            <Button variant="destructive" onClick={() => void doSubmit()} disabled={submitting}>
              {submitting ? 'جارٍ التنفيذ...' : 'تأكيد الخصم'}
            </Button>
          </div>
        </div>
      </Modal>
    </>
  );
}
