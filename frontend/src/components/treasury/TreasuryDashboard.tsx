'use client';
import { DATE_LOCALE, NUMBER_LOCALE } from '@/lib/format';

import { useCallback, useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { treasuryApi } from '@/lib/api';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';
import { useAppSelector } from '@/hooks/redux';
import toast from 'react-hot-toast';
import {
  Wallet,
  Clock,
  ArrowRightLeft,
  MonitorCheck,
  TrendingUp,
  TrendingDown,
  Landmark,
} from 'lucide-react';

/* the API returns these at the top level, with the account list as
   treasuryAccounts and the movement list as recentMovements */
interface DashboardData {
  totalBalance: number;
  pendingDeposits: number;
  pendingTransfers: number;
  openSessions: number;
  treasuryAccounts: Array<{
    _id: string;
    accountName: string;
    accountNumber: string;
    type: string;
    balance: number;
    currency: string;
  }>;
  recentMovements: Array<{
    _id: string;
    movementNumber: string;
    movementType: string;
    amount: number;
    drawer?: { drawerName: string };
    createdAt: string;
  }>;
}

const fmt = (n: number) => Number(n ?? 0).toLocaleString(NUMBER_LOCALE, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const movementTypeLabel = (t: string) => {
  const map: Record<string, string> = {
    cash_in: 'إدخال نقدي',
    cash_out: 'إخراج نقدي',
    transfer_in: 'تحويل وارد',
    transfer_out: 'تحويل صادر',
    adjustment: 'تسوية',
    refund: 'مرتجع',
  };
  return map[t] || t;
};

export default function TreasuryDashboard() {
  const user = useAppSelector((s) => s.auth.user);
  const canView = hasPermission(user?.permissions, PERMISSIONS.TREASURY_VIEW);

  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(() => {
    setLoading(true);
    treasuryApi.getDashboard()
      .then((res) => setData((res.data as { data: DashboardData }).data))
      .catch(() => toast.error('تعذر تحميل لوحة التحكم'))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { void load(); }, [load]);

  if (!canView) return null;

  if (loading) {
    return (
      <Card>
        <CardContent className="py-12 text-center text-muted-foreground">جارٍ تحميل لوحة التحكم...</CardContent>
      </Card>
    );
  }

  if (!data) return null;

  return (
    <div className="space-y-6">
      <h2 className="text-lg font-semibold flex items-center gap-2">
        <Landmark className="h-5 w-5 text-primary" /> لوحة تحكم الخزينة
      </h2>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">إجمالي الأرصدة</p>
                <p className="text-xl font-bold mt-1">{fmt(data.totalBalance)}</p>
              </div>
              <Wallet className="h-8 w-8 text-primary/30" />
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">الإيداعات المعلقة</p>
                <p className="text-xl font-bold mt-1 text-amber-600">{data.pendingDeposits}</p>
              </div>
              <Clock className="h-8 w-8 text-amber-400/30" />
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">التحويلات المعلقة</p>
                <p className="text-xl font-bold mt-1 text-blue-600">{data.pendingTransfers}</p>
              </div>
              <ArrowRightLeft className="h-8 w-8 text-blue-400/30" />
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">الجلسات المفتوحة</p>
                <p className="text-xl font-bold mt-1 text-green-600">{data.openSessions}</p>
              </div>
              <MonitorCheck className="h-8 w-8 text-green-400/30" />
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Treasury Accounts */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">حسابات الخزينة</CardTitle>
          </CardHeader>
          <CardContent>
            {data.treasuryAccounts.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-6">لا توجد حسابات</p>
            ) : (
              <div className="space-y-3">
                {data.treasuryAccounts.map((a) => (
                  <div key={a._id} className="flex items-center justify-between p-3 rounded-lg bg-muted/30">
                    <div>
                      <p className="text-sm font-medium">{a.accountName}</p>
                      <p className="text-xs text-muted-foreground">{a.accountNumber}</p>
                    </div>
                    <p className="text-sm font-bold">{fmt(a.balance)} {a.currency}</p>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Recent Movements */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">آخر الحركات</CardTitle>
          </CardHeader>
          <CardContent>
            {(data.recentMovements || []).length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-6">لا توجد حركات حديثة</p>
            ) : (
              <div className="space-y-3">
                {(data.recentMovements || []).map((m) => (
                  <div key={m._id} className="flex items-center justify-between p-3 rounded-lg bg-muted/30">
                    <div className="flex items-center gap-3">
                      {m.movementType === 'cash_out' || m.movementType === 'transfer_out' ? (
                        <TrendingDown className="h-4 w-4 text-red-500" />
                      ) : (
                        <TrendingUp className="h-4 w-4 text-green-500" />
                      )}
                      <div>
                        <p className="text-sm font-medium">{movementTypeLabel(m.movementType)}</p>
                        <p className="text-xs text-muted-foreground">{m.drawer?.drawerName || '—'} — {new Date(m.createdAt).toLocaleDateString(DATE_LOCALE)}</p>
                      </div>
                    </div>
                    <p className={`text-sm font-bold ${m.movementType === 'cash_out' || m.movementType === 'transfer_out' ? 'text-red-600' : 'text-green-600'}`}>
                      {m.movementType === 'cash_out' || m.movementType === 'transfer_out' ? '-' : '+'}{fmt(m.amount)}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
