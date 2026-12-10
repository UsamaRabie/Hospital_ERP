'use client';
import { NUMBER_LOCALE } from '@/lib/format';

import { useCallback, useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { supplierSettlementApi } from '@/lib/api';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';
import { useAppSelector } from '@/hooks/redux';
import toast from 'react-hot-toast';
import { Clock, AlertTriangle } from 'lucide-react';

interface AgeingRow {
  supplierId: string;
  supplierName: string;
  current: number;
  days31to60: number;
  days61to90: number;
  daysOver90: number;
  total: number;
  count: number;
}

/* the API returns the rows as `ageing` and counts as { total, count } */
interface AgeingData {
  ageing: AgeingRow[];
  summary: {
    total: number;
    count: number;
  };
}

const fmt = (n: number) => Number(n ?? 0).toLocaleString(NUMBER_LOCALE, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function PayableAgeing() {
  const user = useAppSelector((s) => s.auth.user);
  const canView = hasPermission(user?.permissions, PERMISSIONS.TREASURY_VIEW_AGEING);

  const [data, setData] = useState<AgeingData | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(() => {
    setLoading(true);
    supplierSettlementApi.getAgeing()
      .then((res) => setData((res.data as { data: AgeingData }).data))
      .catch(() => toast.error('تعذر تحميل تقرير أعمار الذمم الدائنة'))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { void load(); }, [load]);

  if (!canView) return null;

  if (loading) {
    return (
      <Card>
        <CardContent className="py-12 text-center text-muted-foreground">جارٍ التحميل...</CardContent>
      </Card>
    );
  }

  if (!data) return null;

  const sorted = [...data.ageing].sort((a, b) => b.total - a.total);

  return (
    <div className="space-y-6">
      <h2 className="text-lg font-semibold flex items-center gap-2">
        <Clock className="h-5 w-5 text-primary" /> تقرير أعمار الذمم الدائنة
      </h2>

      {/* Summary Card */}
      <Card>
        <CardContent className="p-4">
          <div className="flex flex-wrap gap-6">
            <div className="flex items-center gap-3">
              <AlertTriangle className="h-8 w-8 text-amber-400" />
              <div>
                <p className="text-sm text-muted-foreground">إجمالي المبالغ المعلقة</p>
                <p className="text-xl font-bold">{fmt(data.summary.total)}</p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <div>
                <p className="text-sm text-muted-foreground">عدد الموردين</p>
                <p className="text-xl font-bold">{data.summary.count}</p>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Ageing Table */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">تفصيل أعمار الذمم حسب المورد</CardTitle>
        </CardHeader>
        <CardContent>
          {sorted.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-6">لا توجد مبالغ معلقة</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-muted-foreground">
                    <th className="text-right py-2 px-3 font-medium">المورد</th>
                    <th className="text-right py-2 px-3 font-medium">العدد</th>
                    <th className="text-right py-2 px-3 font-medium">حالي</th>
                    <th className="text-right py-2 px-3 font-medium">31-60 يوم</th>
                    <th className="text-right py-2 px-3 font-medium">61-90 يوم</th>
                    <th className="text-right py-2 px-3 font-medium">أكثر من 90 يوم</th>
                    <th className="text-right py-2 px-3 font-medium">الإجمالي</th>
                  </tr>
                </thead>
                <tbody>
                  {sorted.map((r) => (
                    <tr key={r.supplierId} className="border-b last:border-0 hover:bg-muted/30">
                      <td className="py-2 px-3 font-medium">{r.supplierName}</td>
                      <td className="py-2 px-3">{r.count}</td>
                      <td className="py-2 px-3">{fmt(r.current)}</td>
                      <td className="py-2 px-3">{fmt(r.days31to60)}</td>
                      <td className="py-2 px-3">{fmt(r.days61to90)}</td>
                      <td className="py-2 px-3">
                        <span className={r.daysOver90 > 0 ? 'text-red-600 font-semibold' : ''}>
                          {fmt(r.daysOver90)}
                        </span>
                      </td>
                      <td className="py-2 px-3 font-bold">{fmt(r.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
