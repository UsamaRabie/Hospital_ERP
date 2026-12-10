'use client';
import { NUMBER_LOCALE } from '@/lib/format';

import { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { analyticsApi } from '@/lib/api';
import { analyticsBody, inventoryData } from '@/lib/analyticsPayload';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';
import { useAppSelector } from '@/hooks/redux';
import toast from 'react-hot-toast';
import KpiCard from './KpiCard';
import AnalyticsFilters from './AnalyticsFilters';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer
} from 'recharts';
import { Package, AlertTriangle, XOctagon } from 'lucide-react';

interface InventoryData {
  totalInventoryValue: number;
  lowStockCount: number;
  outOfStockCount: number;
  inventoryByCategory: Array<{ name: string; value: number }>;
  topConsumedItems: Array<{
    _id: string;
    name: string;
    category: string;
    totalConsumed: number;
    currentStock: number;
  }>;
}

export default function InventoryOverview() {
  const user = useAppSelector((s) => s.auth.user);
  const [data, setData] = useState<InventoryData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!hasPermission(user?.permissions, PERMISSIONS.ANALYTICS_VIEW)) {
      toast.error('ليس لديك صلاحية عرض التحليلات');
      return;
    }
    fetchData();
  }, [user]);

  const fetchData = async (filters?: Record<string, string>) => {
    setLoading(true);
    try {
      const res = await analyticsApi.getInventory(filters);
      setData(inventoryData(analyticsBody(res)) as unknown as InventoryData);
    } catch {
      toast.error('فشل في تحميل البيانات');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <AnalyticsFilters onChange={(f) => fetchData(f)} showBranch />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <KpiCard
          title="قيمة المخزون الإجمالية"
          value={data?.totalInventoryValue ?? 0}
          prefix="$"
          icon={<Package className="h-5 w-5" />}
          loading={loading}
        />
        <KpiCard
          title="الأصناف منخفضة المخزون"
          value={data?.lowStockCount ?? 0}
          icon={<AlertTriangle className="h-5 w-5" />}
          loading={loading}
        />
        <KpiCard
          title="الأصناف نفد مخزونها"
          value={data?.outOfStockCount ?? 0}
          icon={<XOctagon className="h-5 w-5" />}
          loading={loading}
        />
      </div>

      <Card>
        <CardHeader><CardTitle className="text-sm font-medium">المخزون حسب الفئة</CardTitle></CardHeader>
        <CardContent>
          {loading ? <Skeleton className="h-64 w-full" /> : (
            !data?.inventoryByCategory?.length ? (
              <div className="h-64 flex items-center justify-center text-muted-foreground">لا توجد بيانات</div>
            ) : (
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.inventoryByCategory}>
                    <CartesianGrid strokeDasharray="3 3" className="stroke-border/40" />
                    <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 12 }} />
                    <Tooltip />
                    <Legend />
                    <Bar dataKey="value" name="القيمة" fill="#3b82f6" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-sm font-medium">أكثر الأصناف استهلاكاً</CardTitle></CardHeader>
        <CardContent>
          {loading ? (
            <div className="space-y-3">
              {Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-12 w-full" />)}
            </div>
          ) : (
            !data?.topConsumedItems?.length ? (
              <div className="text-center py-8 text-muted-foreground">لا توجد بيانات</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border/60">
                      <th className="text-right py-2 px-3 font-medium text-muted-foreground">الصنف</th>
                      <th className="text-right py-2 px-3 font-medium text-muted-foreground">الفئة</th>
                      <th className="text-right py-2 px-3 font-medium text-muted-foreground">إجمالي الاستهلاك</th>
                      <th className="text-right py-2 px-3 font-medium text-muted-foreground">المخزون الحالي</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.topConsumedItems.map((item) => (
                      <tr key={item._id} className="border-b border-border/30 hover:bg-muted/50">
                        <td className="py-2 px-3 font-medium">{item.name}</td>
                        <td className="py-2 px-3">
                          <Badge variant="info">{item.category}</Badge>
                        </td>
                        <td className="py-2 px-3">{item.totalConsumed.toLocaleString(NUMBER_LOCALE)}</td>
                        <td className="py-2 px-3">
                          <Badge variant={item.currentStock > 0 ? 'success' : 'destructive'}>
                            {item.currentStock.toLocaleString(NUMBER_LOCALE)}
                          </Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          )}
        </CardContent>
      </Card>
    </div>
  );
}
