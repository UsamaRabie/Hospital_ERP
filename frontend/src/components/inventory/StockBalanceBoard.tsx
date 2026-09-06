'use client';

import { useCallback, useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import Pagination, { PaginationState } from '@/components/shared/Pagination';
import { inventoryApi } from '@/lib/api';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';
import { useAppSelector } from '@/hooks/redux';
import toast from 'react-hot-toast';
import { BarChart3, Search, AlertTriangle, RefreshCw, TrendingDown } from 'lucide-react';

interface BalanceRow {
  _id: string;
  item: { _id: string; code: string; name: string; unit?: string; reorderLevel?: number; reorderQuantity?: number };
  warehouse: { _id: string; name: string; code: string };
  availableQuantity: number;
  receivedQuantity: number;
  batchNumber?: string;
  expiryDate?: string;
}

export default function StockBalanceBoard() {
  const user = useAppSelector((s) => s.auth.user);
  const canView = hasPermission(user?.permissions, PERMISSIONS.INVENTORY_VIEW);

  const [rows, setRows] = useState<BalanceRow[]>([]);
  const [pageState, setPageState] = useState<PaginationState>({ page: 1, pages: 1, total: 0 });
  const [search, setSearch] = useState('');
  const [warehouseFilter, setWarehouseFilter] = useState('');
  const [warehouseOptions, setWarehouseOptions] = useState<Array<{ value: string; label: string }>>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await inventoryApi.getStock({
        search: search || undefined,
        warehouse: warehouseFilter || undefined,
        page: pageState.page,
        limit: 15,
      });
      const d = res.data as { stock?: BalanceRow[]; pagination?: PaginationState };
      setRows(d.stock || []);
      if (d.pagination) setPageState(d.pagination);
    } catch {
      toast.error('تعذر تحميل أرصدة المخزون');
    } finally {
      setLoading(false);
    }
  }, [search, warehouseFilter, pageState.page]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    inventoryApi.getStock({ limit: 500 })
      .then((r) => {
        const d = r.data as { stock?: BalanceRow[] };
        const wMap = new Map<string, { value: string; label: string }>();
        (d.stock || []).forEach((s) => {
          if (s.warehouse && !wMap.has(s.warehouse._id)) {
            wMap.set(s.warehouse._id, { value: s.warehouse._id, label: s.warehouse.name });
          }
        });
        setWarehouseOptions(Array.from(wMap.values()));
      })
      .catch(() => undefined);
  }, []);

  const lowStockItems = rows.filter(
    (r) => typeof r.item?.reorderLevel === 'number' && r.availableQuantity <= r.item.reorderLevel
  );

  return (
    <div className="space-y-4">
      {lowStockItems.length > 0 && (
        <Card className="border-amber-500/30 bg-amber-500/5">
          <CardContent className="py-3">
            <div className="flex items-center gap-2 text-amber-600">
              <AlertTriangle className="h-4 w-4" />
              <span className="text-sm font-medium">{lowStockItems.length} أصناف بمخزون منخفض تحتاج إعادة طلب</span>
            </div>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <CardTitle className="flex items-center gap-2 text-lg">
            <BarChart3 className="h-5 w-5 text-primary" /> أرصدة المخزون
          </CardTitle>
          <Button variant="outline" size="sm" onClick={() => void load()}>
            <RefreshCw className="h-4 w-4" />
          </Button>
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
              value={warehouseFilter}
              onChange={(e) => { setWarehouseFilter(e.target.value); setPageState((p) => ({ ...p, page: 1 })); }}
              options={[{ value: '', label: 'كل المخازن' }, ...warehouseOptions]}
            />
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-right text-muted-foreground border-b">
                  <th className="py-2 px-3">الصنف</th>
                  <th className="py-2 px-3">الكود</th>
                  <th className="py-2 px-3">المخزن</th>
                  <th className="py-2 px-3">الكمية المتاحة</th>
                  <th className="py-2 px-3">إجمالي الاستلام</th>
                  <th className="py-2 px-3">حد إعادة الطلب</th>
                  <th className="py-2 px-3">الحالة</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={7} className="py-8 text-center text-muted-foreground">جارٍ التحميل...</td></tr>
                ) : rows.length === 0 ? (
                  <tr><td colSpan={7} className="py-8 text-center text-muted-foreground">لا توجد أرصدة</td></tr>
                ) : (
                  rows.map((row) => {
                    const isLow = typeof row.item?.reorderLevel === 'number' && row.availableQuantity <= row.item.reorderLevel;
                    return (
                      <tr key={row._id} className={`border-b last:border-0 hover:bg-muted/40 ${isLow ? 'bg-amber-500/5' : ''}`}>
                        <td className="py-2 px-3">{row.item?.name || '-'}</td>
                        <td className="py-2 px-3 font-mono text-xs">{row.item?.code || '-'}</td>
                        <td className="py-2 px-3">{row.warehouse?.name || '-'}</td>
                        <td className="py-2 px-3 font-mono">
                          <span className={isLow ? 'text-amber-600 font-semibold' : ''}>{row.availableQuantity}</span>
                        </td>
                        <td className="py-2 px-3 font-mono text-muted-foreground">{row.receivedQuantity}</td>
                        <td className="py-2 px-3 font-mono text-muted-foreground">{row.item?.reorderLevel ?? '-'}</td>
                        <td className="py-2 px-3">
                          <Badge variant={isLow ? 'warning' : 'success'}>
                            {isLow ? <TrendingDown className="h-3 w-3 ml-1 inline" /> : null}
                            {isLow ? 'منخفض' : 'متوفر'}
                          </Badge>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
          <Pagination {...pageState} onChange={(page) => setPageState((p) => ({ ...p, page }))} />
        </CardContent>
      </Card>

      {!canView && null}
    </div>
  );
}
