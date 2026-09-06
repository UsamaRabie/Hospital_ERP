'use client';

import { useCallback, useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Modal } from '@/components/ui/modal';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import Pagination, { PaginationState } from '@/components/shared/Pagination';
import { inventoryApi } from '@/lib/api';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';
import { useAppSelector } from '@/hooks/redux';
import toast from 'react-hot-toast';
import { Package, Search, PlusCircle, AlertTriangle, RefreshCw } from 'lucide-react';

interface StockRow {
  _id: string;
  item: { _id: string; code: string; name: string; unit?: string; category?: string; reorderLevel?: number; reorderQuantity?: number };
  warehouse: { _id: string; name: string; code: string };
  availableQuantity: number;
  receivedQuantity: number;
  batchNumber?: string;
  expiryDate?: string;
}

const categoryLabels: Record<string, string> = {
  medication: 'أدوية',
  surgical: 'جراحية',
  office: 'مكتبية',
  cleaning: 'تنظيف',
  maintenance: 'صيانة',
  other: 'أخرى',
};

export default function InventoryItemsManager() {
  const user = useAppSelector((s) => s.auth.user);
  const canView = hasPermission(user?.permissions, PERMISSIONS.INVENTORY_VIEW);
  const canCreate = hasPermission(user?.permissions, PERMISSIONS.INVENTORY_RECEIVE);

  const [rows, setRows] = useState<StockRow[]>([]);
  const [pageState, setPageState] = useState<PaginationState>({ page: 1, pages: 1, total: 0 });
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [receiveOpen, setReceiveOpen] = useState(false);
  const [receiveForm, setReceiveForm] = useState({
    item: '', warehouse: '', batchNumber: '', expiryDate: '', quantity: '', unitCost: '', reason: '',
  });
  const [warehouses, setWarehouses] = useState<Array<{ _id: string; name: string; code: string }>>([]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await inventoryApi.getStock({
        search: search || undefined,
        category: categoryFilter || undefined,
        page: pageState.page,
        limit: 10,
      });
      const d = res.data as { stock?: StockRow[]; pagination?: PaginationState };
      setRows(d.stock || []);
      if (d.pagination) setPageState(d.pagination);
    } catch {
      toast.error('تعذر تحميل بيانات المخزون');
    } finally {
      setLoading(false);
    }
  }, [search, categoryFilter, pageState.page]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    inventoryApi.getStock({ limit: 100 })
      .then((r) => {
        const d = r.data as { stock?: StockRow[] };
        const wMap = new Map<string, { _id: string; name: string; code: string }>();
        (d.stock || []).forEach((s) => {
          if (s.warehouse) wMap.set(s.warehouse._id, s.warehouse);
        });
        setWarehouses(Array.from(wMap.values()));
      })
      .catch(() => undefined);
  }, []);

  const submitReceive = async () => {
    if (!receiveForm.item || !receiveForm.warehouse || !receiveForm.quantity) {
      return toast.error('الصنف والمخزون والكمية مطلوبة');
    }
    try {
      await inventoryApi.receive({
        itemId: receiveForm.item,
        warehouseId: receiveForm.warehouse,
        batchNumber: receiveForm.batchNumber || undefined,
        expiryDate: receiveForm.expiryDate || undefined,
        quantity: Number(receiveForm.quantity),
        unitCost: receiveForm.unitCost ? Number(receiveForm.unitCost) : undefined,
        reason: receiveForm.reason || undefined,
      });
      toast.success('تم استلام المخزون بنجاح');
      setReceiveOpen(false);
      setReceiveForm({ item: '', warehouse: '', batchNumber: '', expiryDate: '', quantity: '', unitCost: '', reason: '' });
      void load();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(msg || 'فشل استلام المخزون');
    }
  };

  const groupedItems = rows.reduce<Record<string, StockRow[]>>((acc, row) => {
    const key = row.item?._id || row._id;
    if (!acc[key]) acc[key] = [];
    acc[key].push(row);
    return acc;
  }, {});

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <CardTitle className="flex items-center gap-2 text-lg">
            <Package className="h-5 w-5 text-primary" /> إدارة أصناف المخزون
          </CardTitle>
          {canCreate && (
            <Button onClick={() => setReceiveOpen(true)} size="sm">
              <PlusCircle className="h-4 w-4 ml-1" /> استلام مخزون
            </Button>
          )}
        </CardHeader>
        <CardContent>
          <div className="flex flex-col sm:flex-row gap-3 mb-4">
            <div className="relative flex-1">
              <Search className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="بحث بالاسم أو الكود..."
                value={search}
                onChange={(e) => { setSearch(e.target.value); setPageState((p) => ({ ...p, page: 1 })); }}
                className="pr-9"
              />
            </div>
            <Select
              className="sm:w-48"
              value={categoryFilter}
              onChange={(e) => { setCategoryFilter(e.target.value); setPageState((p) => ({ ...p, page: 1 })); }}
              options={[
                { value: '', label: 'كل الفئات' },
                ...Object.entries(categoryLabels).map(([value, label]) => ({ value, label })),
              ]}
            />
            <Button variant="outline" size="sm" onClick={() => void load()}>
              <RefreshCw className="h-4 w-4" />
            </Button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-right text-muted-foreground border-b">
                  <th className="py-2 px-3">الكود</th>
                  <th className="py-2 px-3">الاسم</th>
                  <th className="py-2 px-3">الفئة</th>
                  <th className="py-2 px-3">الوحدة</th>
                  <th className="py-2 px-3">المخزن</th>
                  <th className="py-2 px-3">الكمية المتاحة</th>
                  <th className="py-2 px-3">حد إعادة الطلب</th>
                  <th className="py-2 px-3">الحالة</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={8} className="py-8 text-center text-muted-foreground">جارٍ التحميل...</td></tr>
                ) : rows.length === 0 ? (
                  <tr><td colSpan={8} className="py-8 text-center text-muted-foreground">لا توجد بيانات مخزون</td></tr>
                ) : (
                  Object.entries(groupedItems).map(([itemId, stockEntries]) =>
                    stockEntries.map((row, idx) => {
                      const isLow = typeof row.item?.reorderLevel === 'number' && row.availableQuantity <= row.item.reorderLevel;
                      return (
                        <tr key={`${row._id}-${idx}`} className={`border-b last:border-0 hover:bg-muted/40 ${isLow ? 'bg-amber-500/5' : ''}`}>
                          {idx === 0 ? (
                            <>
                              <td className="py-2 px-3 font-mono text-xs" rowSpan={stockEntries.length}>{row.item?.code || '-'}</td>
                              <td className="py-2 px-3" rowSpan={stockEntries.length}>{row.item?.name || '-'}</td>
                              <td className="py-2 px-3" rowSpan={stockEntries.length}>{categoryLabels[row.item?.category || ''] || row.item?.category || '-'}</td>
                              <td className="py-2 px-3" rowSpan={stockEntries.length}>{row.item?.unit || '-'}</td>
                            </>
                          ) : null}
                          <td className="py-2 px-3">{row.warehouse?.name || '-'}</td>
                          <td className="py-2 px-3 font-mono">{row.availableQuantity}</td>
                          {idx === 0 ? (
                            <td className="py-2 px-3 font-mono" rowSpan={stockEntries.length}>{row.item?.reorderLevel ?? '-'}</td>
                          ) : null}
                          <td className="py-2 px-3">
                            <Badge variant={isLow ? 'warning' : 'success'}>
                              {isLow ? <AlertTriangle className="h-3 w-3 ml-1 inline" /> : null}
                              {isLow ? 'مخزون منخفض' : 'متوفر'}
                            </Badge>
                          </td>
                        </tr>
                      );
                    })
                  )
                )}
              </tbody>
            </table>
          </div>
          <Pagination {...pageState} onChange={(page) => setPageState((p) => ({ ...p, page }))} />
        </CardContent>
      </Card>

      <Modal isOpen={receiveOpen} onClose={() => setReceiveOpen(false)} title="استلام مخزون جديد">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Select
            label="المخزن *"
            value={receiveForm.warehouse}
            onChange={(e) => setReceiveForm({ ...receiveForm, warehouse: e.target.value })}
            options={[{ value: '', label: '— اختر المخزن —' }, ...warehouses.map((w) => ({ value: w._id, label: `${w.name} (${w.code})` }))]}
          />
          <Input label="رقم التشغيلة" value={receiveForm.batchNumber} onChange={(e) => setReceiveForm({ ...receiveForm, batchNumber: e.target.value })} />
          <Input label="تاريخ الانتهاء" type="date" value={receiveForm.expiryDate} onChange={(e) => setReceiveForm({ ...receiveForm, expiryDate: e.target.value })} />
          <Input label="الكمية *" type="number" value={receiveForm.quantity} onChange={(e) => setReceiveForm({ ...receiveForm, quantity: e.target.value })} />
          <Input label="تكلفة الوحدة" type="number" value={receiveForm.unitCost} onChange={(e) => setReceiveForm({ ...receiveForm, unitCost: e.target.value })} />
          <Input label="السبب" value={receiveForm.reason} onChange={(e) => setReceiveForm({ ...receiveForm, reason: e.target.value })} />
        </div>
        <div className="flex justify-end gap-2 mt-4">
          <Button variant="outline" onClick={() => setReceiveOpen(false)}>إلغاء</Button>
          <Button onClick={() => void submitReceive()}>تأكيد الاستلام</Button>
        </div>
      </Modal>

      {!canView && !canCreate && null}
    </div>
  );
}
