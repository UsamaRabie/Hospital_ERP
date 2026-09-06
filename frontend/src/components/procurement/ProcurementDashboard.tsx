'use client';

import { useEffect, useState } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { StatCard } from '@/components/shared/StatCard';
import { procurementApi } from '@/lib/api';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';
import { useAppSelector } from '@/hooks/redux';
import toast from 'react-hot-toast';
import { ClipboardList, ShoppingCart, PackageCheck, PackageX, FileText, Wallet, RefreshCw } from 'lucide-react';

interface DashboardData {
  purchaseRequests?: { total: number };
  purchaseOrders?: { total: number; totalValue: number };
  goodsReceipts?: { total: number };
  purchaseReturns?: { total: number; totalValue: number };
  supplierInvoices?: { total: number };
  budgets?: { allocated: number; committed: number; spent: number } | null;
}

export default function ProcurementDashboard() {
  const user = useAppSelector((s) => s.auth.user);
  const canView = hasPermission(user?.permissions, PERMISSIONS.PROCUREMENT_VIEW_ANALYTICS);

  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = async (silent = false) => {
    if (!silent) setLoading(true);
    setRefreshing(true);
    try {
      const res = await procurementApi.getDashboard();
      setData(res.data as DashboardData);
    } catch {
      toast.error('تعذر تحميل مؤشرات لوحة المشتريات');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => { void load(); }, []);

  if (!canView) {
    return (
      <Card>
        <CardContent className="py-8 text-center text-muted-foreground">لا تملك صلاحية عرض لوحة المشتريات</CardContent>
      </Card>
    );
  }

  if (loading && !data) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <Card key={i}><CardContent className="p-6"><div className="animate-pulse h-20 bg-muted rounded-md" /></CardContent></Card>
          ))}
        </div>
      </div>
    );
  }

  const budgetUtilization = data?.budgets?.allocated ? Math.round(((data.budgets.committed + data.budgets.spent) / data.budgets.allocated) * 100) : 0;

  return (
    <div className="space-y-6">
      <div className="flex justify-end">
        <button onClick={() => void load(true)} className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
          <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
          تحديث
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <StatCard
          title="طلبات الشراء"
          value={data?.purchaseRequests?.total ?? 0}
          icon={<ClipboardList className="h-6 w-6" />}
          description="إجمالي طلبات الشراء"
        />
        <StatCard
          title="قيمة أوامر الشراء"
          value={(data?.purchaseOrders?.totalValue ?? 0).toLocaleString('ar-EG')}
          icon={<ShoppingCart className="h-6 w-6" />}
          description={`${data?.purchaseOrders?.total ?? 0} أمر شراء`}
        />
        <StatCard
          title="إيصالات الاستلام"
          value={data?.goodsReceipts?.total ?? 0}
          icon={<PackageCheck className="h-6 w-6" />}
          description="الاستلامات المرحّلة"
        />
        <StatCard
          title="مرتجعات الشراء"
          value={data?.purchaseReturns?.total ?? 0}
          icon={<PackageX className="h-6 w-6" />}
          description={`قيمة ${(data?.purchaseReturns?.totalValue ?? 0).toLocaleString('ar-EG')}`}
        />
        <StatCard
          title="فواتير الموردين"
          value={data?.supplierInvoices?.total ?? 0}
          icon={<FileText className="h-6 w-6" />}
          description="إجمالي الفواتير"
        />
        <StatCard
          title="استخدام الميزانية"
          value={`${budgetUtilization}%`}
          icon={<Wallet className="h-6 w-6" />}
          description={data?.budgets ? `المخصص ${data.budgets.allocated.toLocaleString('ar-EG')}` : 'لا توجد ميزانيات نشطة'}
        />
      </div>
    </div>
  );
}
