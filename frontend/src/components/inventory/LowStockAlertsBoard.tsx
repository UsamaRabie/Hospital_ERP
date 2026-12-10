'use client';
import RowActions from '@/components/shared/RowActions';
import { DATE_LOCALE } from '@/lib/format';

import { useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { inventoryApi } from '@/lib/api';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';
import { useAppSelector } from '@/hooks/redux';
import toast from 'react-hot-toast';
import { AlertTriangle, Clock, PackagePlus } from 'lucide-react';

interface LowStockItem {
  _id: string;
  itemName: string;
  warehouse: string;
  available: number;
  reorderLevel: number;
  reorderQuantity: number;
}

interface ExpiringItem {
  _id: string;
  itemName: string;
  warehouse: string;
  batchNumber: string;
  expiryDate: string;
  quantity: number;
}

export default function LowStockAlertsBoard({ onOpenReceive }: { onOpenReceive?: () => void }) {
  const user = useAppSelector((s) => s.auth.user);
  const canReceive = hasPermission(user?.permissions, PERMISSIONS.INVENTORY_RECEIVE);

  const [lowStock, setLowStock] = useState<LowStockItem[]>([]);
  const [expiring, setExpiring] = useState<ExpiringItem[]>([]);
  const [loadingLow, setLoadingLow] = useState(true);
  const [loadingExp, setLoadingExp] = useState(true);

  useEffect(() => {
    inventoryApi.getLowStock()
      .then((r) => setLowStock(((r.data as { items?: LowStockItem[] }).items) || []))
      .catch(() => toast.error('تعذر تحميل بنود المخزون المنخفض'))
      .finally(() => setLoadingLow(false));

    inventoryApi.getExpiring({ days: 30 })
      .then((r) => setExpiring(((r.data as { items?: ExpiringItem[] }).items) || []))
      .catch(() => toast.error('تعذر تحميل الدفعات القاربت الانتهاء'))
      .finally(() => setLoadingExp(false));
  }, []);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      {/* Low Stock */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <CardTitle className="flex items-center gap-2 text-lg"><AlertTriangle className="h-5 w-5 text-orange-500" /> مخزون منخفض</CardTitle>
          <Badge variant="secondary">{lowStock.length}</Badge>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-right text-muted-foreground border-b">
                  <th className="py-2 px-3">الصنف</th>
                  <th className="py-2 px-3">المستودع</th>
                  <th className="py-2 px-3">المتوفر</th>
                  <th className="py-2 px-3">حد إعادة الطلب</th>
                  <th className="py-2 px-3">النقص</th>
                  <th className="py-2 px-3">إجراء</th>
                </tr>
              </thead>
              <tbody>
                {loadingLow ? (
                  <tr><td colSpan={6} className="py-8 text-center text-muted-foreground">جارٍ التحميل...</td></tr>
                ) : lowStock.length === 0 ? (
                  <tr><td colSpan={6} className="py-8 text-center text-muted-foreground">لا يوجد مخزون منخفض</td></tr>
                ) : lowStock.map((item) => {
                  const deficit = item.reorderLevel - item.available;
                  const isCritical = deficit > 0;
                  const isAtLevel = item.available === item.reorderLevel;
                  return (
                    <tr key={item._id} className={`border-b last:border-0 ${isCritical ? 'bg-red-50 dark:bg-red-950/20' : isAtLevel ? 'bg-yellow-50 dark:bg-yellow-950/20' : ''}`}>
                      <td className="py-2 px-3">{item.itemName}</td>
                      <td className="py-2 px-3 text-xs">{item.warehouse}</td>
                      <td className="py-2 px-3 font-mono">{item.available}</td>
                      <td className="py-2 px-3 font-mono">{item.reorderLevel}</td>
                      <td className="py-2 px-3">
                        <Badge variant={isCritical ? 'destructive' : 'secondary'}>{deficit > 0 ? deficit : 0}</Badge>
                      </td>
                      <td className="py-2 px-3"><RowActions>
                        {canReceive && onOpenReceive && (
                          <Button variant="outline" size="sm" onClick={onOpenReceive}><PackagePlus className="h-3.5 w-3.5 ml-1" /> استلام</Button>
                        )}
                      </RowActions></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Expiring Batches */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <CardTitle className="flex items-center gap-2 text-lg"><Clock className="h-5 w-5 text-yellow-500" /> دفعات قاربة الانتهاء</CardTitle>
          <Badge variant="secondary">{expiring.length}</Badge>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-right text-muted-foreground border-b">
                  <th className="py-2 px-3">الصنف</th>
                  <th className="py-2 px-3">الدفعة</th>
                  <th className="py-2 px-3">المستودع</th>
                  <th className="py-2 px-3">الكمية</th>
                  <th className="py-2 px-3">تاريخ الانتهاء</th>
                </tr>
              </thead>
              <tbody>
                {loadingExp ? (
                  <tr><td colSpan={5} className="py-8 text-center text-muted-foreground">جارٍ التحميل...</td></tr>
                ) : expiring.length === 0 ? (
                  <tr><td colSpan={5} className="py-8 text-center text-muted-foreground">لا توجد دفعات قاربة الانتهاء</td></tr>
                ) : expiring.map((item) => {
                  const daysLeft = Math.ceil((new Date(item.expiryDate).getTime() - Date.now()) / 86400000);
                  return (
                    <tr key={item._id} className="border-b last:border-0 bg-yellow-50 dark:bg-yellow-950/20">
                      <td className="py-2 px-3">{item.itemName}</td>
                      <td className="py-2 px-3 font-mono text-xs">{item.batchNumber}</td>
                      <td className="py-2 px-3 text-xs">{item.warehouse}</td>
                      <td className="py-2 px-3 font-mono">{item.quantity}</td>
                      <td className="py-2 px-3 text-xs">
                        {new Date(item.expiryDate).toLocaleDateString(DATE_LOCALE)}
                        <span className="block text-destructive font-medium">{daysLeft} يوم متبقي</span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
