'use client';
import { DATE_LOCALE, NUMBER_LOCALE } from '@/lib/format';

import { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { analyticsApi } from '@/lib/api';
import { analyticsBody, treasuryData } from '@/lib/analyticsPayload';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';
import { useAppSelector } from '@/hooks/redux';
import toast from 'react-hot-toast';
import KpiCard from './KpiCard';
import AnalyticsFilters from './AnalyticsFilters';
import { Wallet, CreditCard, ArrowDownCircle, ArrowUpCircle } from 'lucide-react';

interface TreasuryData {
  totalCashPosition: number;
  treasuryAccounts: Array<{
    _id: string;
    name: string;
    balance: number;
    currency: string;
  }>;
  openSessions: number;
  pendingDeposits: number;
  pendingTransfers: number;
  cashDrawerBalances: Array<{
    _id: string;
    name: string;
    branch: string;
    balance: number;
    status: string;
  }>;
  recentMovements: Array<{
    _id: string;
    type: string;
    amount: number;
    description: string;
    date: string;
    session: string;
  }>;
}

export default function TreasuryOverview() {
  const user = useAppSelector((s) => s.auth.user);
  const [data, setData] = useState<TreasuryData | null>(null);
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
      const res = await analyticsApi.getTreasury(filters);
      setData(treasuryData(analyticsBody(res)) as unknown as TreasuryData);
    } catch {
      toast.error('فشل في تحميل البيانات');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <AnalyticsFilters onChange={(f) => fetchData(f)} showBranch />

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          title="إجمالي النقد"
          value={data?.totalCashPosition ?? 0}
          prefix="$"
          icon={<Wallet className="h-5 w-5" />}
          loading={loading}
        />
        <KpiCard
          title="الجلسات المفتوحة"
          value={data?.openSessions ?? 0}
          icon={<CreditCard className="h-5 w-5" />}
          loading={loading}
        />
        <KpiCard
          title="الإيداعات قيد الانتظار"
          value={data?.pendingDeposits ?? 0}
          icon={<ArrowDownCircle className="h-5 w-5" />}
          loading={loading}
        />
        <KpiCard
          title="التحويلات قيد الانتظار"
          value={data?.pendingTransfers ?? 0}
          icon={<ArrowUpCircle className="h-5 w-5" />}
          loading={loading}
        />
      </div>

      <Card>
        <CardHeader><CardTitle className="text-sm font-medium">أرصدة حسابات الخزينة</CardTitle></CardHeader>
        <CardContent>
          {loading ? (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-20 w-full" />)}
            </div>
          ) : (
            !data?.treasuryAccounts?.length ? (
              <div className="text-center py-8 text-muted-foreground">لا توجد حسابات خزينة</div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {data.treasuryAccounts.map((account) => (
                  <div key={account._id} className="p-4 rounded-lg border border-border/60 bg-muted/30">
                    <p className="text-sm text-muted-foreground">{account.name}</p>
                    <p className="text-xl font-bold mt-1">${account.balance.toLocaleString(NUMBER_LOCALE)}</p>
                    <Badge variant="info" className="mt-2">{account.currency}</Badge>
                  </div>
                ))}
              </div>
            )
          )}
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader><CardTitle className="text-sm font-medium">أرصدة خزائن النقد</CardTitle></CardHeader>
          <CardContent>
            {loading ? (
              <div className="space-y-3">
                {Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-12 w-full" />)}
              </div>
            ) : (
              !data?.cashDrawerBalances?.length ? (
                <div className="text-center py-8 text-muted-foreground">لا توجد خزائن نقد</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-border/60">
                        <th className="text-right py-2 px-3 font-medium text-muted-foreground">الخزنة</th>
                        <th className="text-right py-2 px-3 font-medium text-muted-foreground">الفرع</th>
                        <th className="text-right py-2 px-3 font-medium text-muted-foreground">الرصيد</th>
                        <th className="text-right py-2 px-3 font-medium text-muted-foreground">الحالة</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.cashDrawerBalances.map((drawer) => (
                        <tr key={drawer._id} className="border-b border-border/30 hover:bg-muted/50">
                          <td className="py-2 px-3 font-medium">{drawer.name}</td>
                          <td className="py-2 px-3">{drawer.branch}</td>
                          <td className="py-2 px-3 font-medium">${drawer.balance.toLocaleString(NUMBER_LOCALE)}</td>
                          <td className="py-2 px-3">
                            <Badge variant={drawer.status === 'open' ? 'success' : 'secondary'}>
                              {drawer.status === 'open' ? 'مفتوحة' : 'مغلقة'}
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

        <Card>
          <CardHeader><CardTitle className="text-sm font-medium">آخر الحركات النقدية</CardTitle></CardHeader>
          <CardContent>
            {loading ? (
              <div className="space-y-3">
                {Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-12 w-full" />)}
              </div>
            ) : (
              !data?.recentMovements?.length ? (
                <div className="text-center py-8 text-muted-foreground">لا توجد حركات حديثة</div>
              ) : (
                <div className="space-y-3 max-h-80 overflow-y-auto">
                  {data.recentMovements.map((movement) => (
                    <div key={movement._id} className="flex items-center justify-between p-3 rounded-lg border border-border/40">
                      <div className="flex items-center gap-3">
                        {movement.type === 'in' ? (
                          <ArrowDownCircle className="h-5 w-5 text-medical" />
                        ) : (
                          <ArrowUpCircle className="h-5 w-5 text-destructive" />
                        )}
                        <div>
                          <p className="text-sm font-medium">{movement.description}</p>
                          <p className="text-xs text-muted-foreground">{new Date(movement.date).toLocaleDateString(DATE_LOCALE)}</p>
                        </div>
                      </div>
                      <span className={`text-sm font-bold ${movement.type === 'in' ? 'text-medical' : 'text-destructive'}`}>
                        {movement.type === 'in' ? '+' : '-'}${movement.amount.toLocaleString(NUMBER_LOCALE)}
                      </span>
                    </div>
                  ))}
                </div>
              )
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
