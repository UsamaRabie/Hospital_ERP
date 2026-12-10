'use client';

import { useCallback, useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { inventoryApi } from '@/lib/api';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';
import { useAppSelector } from '@/hooks/redux';
import toast from 'react-hot-toast';
import { Warehouse, RefreshCw, Package, TrendingUp, TrendingDown } from 'lucide-react';

interface WarehouseStockRow {
  _id: string;
  warehouse: { _id: string; name: string; code: string; type?: string; isActive?: boolean };
  item: { _id: string; name: string; code: string };
  availableQuantity: number;
  receivedQuantity: number;
}

interface WarehouseInfo {
  _id: string;
  name: string;
  code: string;
  type?: string;
  isActive: boolean;
  totalItems: number;
  totalQuantity: number;
}

const warehouseTypeLabels: Record<string, string> = {
  main: 'رئيسي',
  branch: 'فرعي',
  pharmacy: 'صيدلية',
  laboratory: 'مختبر',
  radiology: 'أشعة',
  emergency: 'طوارئ',
  storage: 'تخزين',
  other: 'أخرى',
};

export default function WarehouseManager() {
  const user = useAppSelector((s) => s.auth.user);
  const canView = hasPermission(user?.permissions, PERMISSIONS.INVENTORY_VIEW);

  const [warehouses, setWarehouses] = useState<WarehouseInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await inventoryApi.getStock({ limit: 500 });
      const d = res.data as { stock?: WarehouseStockRow[] };
      const stock = d.stock || [];

      const wMap = new Map<string, WarehouseInfo>();
      stock.forEach((s) => {
        if (!s.warehouse) return;
        const wid = s.warehouse._id;
        if (!wMap.has(wid)) {
          wMap.set(wid, {
            _id: wid,
            name: s.warehouse.name,
            code: s.warehouse.code,
            type: s.warehouse.type,
            isActive: s.warehouse.isActive ?? true,
            totalItems: 0,
            totalQuantity: 0,
          });
        }
        const w = wMap.get(wid)!;
        w.totalItems += 1;
        w.totalQuantity += s.availableQuantity;
      });

      setWarehouses(Array.from(wMap.values()));
    } catch {
      toast.error('تعذر تحميل بيانات المخازن');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const filtered = warehouses.filter((w) =>
    !search || w.name.includes(search) || w.code.includes(search)
  );

  const totalItems = filtered.reduce((sum, w) => sum + w.totalItems, 0);
  const totalQty = filtered.reduce((sum, w) => sum + w.totalQuantity, 0);

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <CardTitle className="flex items-center gap-2 text-lg">
            <Warehouse className="h-5 w-5 text-primary" /> المخازن
          </CardTitle>
          <Button variant="outline" size="sm" onClick={() => void load()}>
            <RefreshCw className="h-4 w-4" />
          </Button>
        </CardHeader>
        <CardContent>
          <div className="flex flex-col sm:flex-row gap-3 mb-4">
            <div className="relative flex-1">
              <Warehouse className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="بحث بالاسم أو الكود..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pr-9"
              />
            </div>
          </div>

          {!loading && filtered.length > 0 && (
            <div className="flex gap-4 mb-4 text-sm text-muted-foreground">
              <span>{filtered.length} مخازن</span>
              <span>{totalItems} صنف إجمالي</span>
              <span>{totalQty} وحدة متاحة</span>
            </div>
          )}

          {loading ? (
            <p className="py-8 text-center text-muted-foreground">جارٍ التحميل...</p>
          ) : filtered.length === 0 ? (
            <p className="py-8 text-center text-muted-foreground">لا توجد مخازن</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {filtered.map((w) => (
                <div key={w._id} className="rounded-xl border p-4 space-y-3 hover:shadow-md transition-shadow">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <div className="h-10 w-10 rounded-lg bg-primary/10 flex items-center justify-center">
                        <Warehouse className="h-5 w-5 text-primary" />
                      </div>
                      <div>
                        <p className="font-medium text-sm">{w.name}</p>
                        <p className="text-xs text-muted-foreground font-mono">{w.code}</p>
                      </div>
                    </div>
                    <Badge variant={w.isActive ? 'success' : 'destructive'}>
                      {w.isActive ? 'نشط' : 'غير نشط'}
                    </Badge>
                  </div>
                  <div className="flex items-center gap-4 text-xs text-muted-foreground">
                    <span className="flex items-center gap-1">
                      <Package className="h-3.5 w-3.5" /> {w.totalItems} صنف
                    </span>
                    <span className="flex items-center gap-1">
                      <TrendingUp className="h-3.5 w-3.5" /> {w.totalQuantity} وحدة
                    </span>
                  </div>
                  {w.type && (
                    <Badge variant="outline" className="text-xs">
                      {warehouseTypeLabels[w.type] || w.type}
                    </Badge>
                  )}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {!canView && null}
    </div>
  );
}
