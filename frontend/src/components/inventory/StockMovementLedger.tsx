'use client';
import { DATE_LOCALE, formatAmount, formatNumber } from '@/lib/format';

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
import { ScrollText, Search, RefreshCw } from 'lucide-react';

interface MovementRow {
  _id: string;
  movementNumber: string;
  type: string;
  quantity: number;
  unitCost?: number;
  reference?: string;
  reason?: string;
  performedBy?: { name?: string };
  createdAt: string;
  item?: { name?: string; code?: string };
  warehouse?: { name?: string; code?: string };
}

const movementTypeLabels: Record<string, { label: string; variant: 'default' | 'success' | 'destructive' | 'warning' | 'info' | 'secondary' }> = {
  receive: { label: 'استلام', variant: 'success' },
  deduct: { label: 'صرف', variant: 'destructive' },
  adjust_in: { label: 'تعديل صادر', variant: 'info' },
  adjust_out: { label: 'تعديل وارد', variant: 'warning' },
  transfer_in: { label: 'تحويل وارد', variant: 'secondary' },
  transfer_out: { label: 'تحويل صادر', variant: 'default' },
};

export default function StockMovementLedger() {
  const user = useAppSelector((s) => s.auth.user);
  const canView = hasPermission(user?.permissions, PERMISSIONS.INVENTORY_VIEW);

  const [rows, setRows] = useState<MovementRow[]>([]);
  const [pageState, setPageState] = useState<PaginationState>({ page: 1, pages: 1, total: 0 });
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [warehouseFilter, setWarehouseFilter] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [loading, setLoading] = useState(true);
  const [warehouseOptions, setWarehouseOptions] = useState<Array<{ value: string; label: string }>>([]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await inventoryApi.getMovements({
        search: search || undefined,
        type: typeFilter || undefined,
        warehouse: warehouseFilter || undefined,
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
        page: pageState.page,
        limit: 15,
      });
      const d = res.data as { movements?: MovementRow[]; pagination?: PaginationState };
      setRows(d.movements || []);
      if (d.pagination) setPageState(d.pagination);
    } catch {
      toast.error('تعذر تحميل سجل الحركات');
    } finally {
      setLoading(false);
    }
  }, [search, typeFilter, warehouseFilter, dateFrom, dateTo, pageState.page]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    inventoryApi.getStock({ limit: 500 })
      .then((r) => {
        const d = r.data as { stock?: Array<{ warehouse?: { _id: string; name: string } }> };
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

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <CardTitle className="flex items-center gap-2 text-lg">
            <ScrollText className="h-5 w-5 text-primary" /> سجل حركات المخزون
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
                placeholder="بحث بالرقم أو المرجع..."
                value={search}
                onChange={(e) => { setSearch(e.target.value); setPageState((p) => ({ ...p, page: 1 })); }}
                className="pr-9"
              />
            </div>
            <Select
              className="sm:w-40"
              value={typeFilter}
              onChange={(e) => { setTypeFilter(e.target.value); setPageState((p) => ({ ...p, page: 1 })); }}
              options={[
                { value: '', label: 'كل الأنواع' },
                ...Object.entries(movementTypeLabels).map(([value, { label }]) => ({ value, label })),
              ]}
            />
            <Select
              className="sm:w-44"
              value={warehouseFilter}
              onChange={(e) => { setWarehouseFilter(e.target.value); setPageState((p) => ({ ...p, page: 1 })); }}
              options={[{ value: '', label: 'كل المخازن' }, ...warehouseOptions]}
            />
            <Input
              type="date"
              className="sm:w-36"
              value={dateFrom}
              onChange={(e) => { setDateFrom(e.target.value); setPageState((p) => ({ ...p, page: 1 })); }}
            />
            <Input
              type="date"
              className="sm:w-36"
              value={dateTo}
              onChange={(e) => { setDateTo(e.target.value); setPageState((p) => ({ ...p, page: 1 })); }}
            />
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-right text-muted-foreground border-b">
                  <th className="py-2 px-3">التاريخ</th>
                  <th className="py-2 px-3">رقم الحركة</th>
                  <th className="py-2 px-3">الصنف</th>
                  <th className="py-2 px-3">المخزن</th>
                  <th className="py-2 px-3">النوع</th>
                  <th className="py-2 px-3">الكمية</th>
                  <th className="py-2 px-3">تكلفة الوحدة</th>
                  <th className="py-2 px-3">المرجع</th>
                  <th className="py-2 px-3">بواسطة</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={9} className="py-8 text-center text-muted-foreground">جارٍ التحميل...</td></tr>
                ) : rows.length === 0 ? (
                  <tr><td colSpan={9} className="py-8 text-center text-muted-foreground">لا توجد حركات</td></tr>
                ) : (
                  rows.map((row) => {
                    const typeInfo = movementTypeLabels[row.type] || { label: row.type, variant: 'outline' as const };
                    return (
                      <tr key={row._id} className="border-b last:border-0 hover:bg-muted/40">
                        <td className="py-2 px-3 text-xs whitespace-nowrap">{new Date(row.createdAt).toLocaleDateString(DATE_LOCALE)}</td>
                        <td className="py-2 px-3 font-mono text-xs">{row.movementNumber}</td>
                        <td className="py-2 px-3">{row.item?.name || '-'}<span className="block text-xs text-muted-foreground">{row.item?.code}</span></td>
                        <td className="py-2 px-3">{row.warehouse?.name || '-'}</td>
                        <td className="py-2 px-3"><Badge variant={typeInfo.variant}>{typeInfo.label}</Badge></td>
                        <td className="py-2 px-3 font-mono">{formatNumber(row.quantity)}</td>
                        <td className="py-2 px-3 font-mono text-xs">{typeof row.unitCost === 'number' ? formatAmount(row.unitCost) : '-'}</td>
                        <td className="py-2 px-3 text-xs">{row.reference || row.reason || '-'}</td>
                        <td className="py-2 px-3 text-xs">{row.performedBy?.name || '-'}</td>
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
