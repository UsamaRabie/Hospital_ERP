'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { Users, UserCheck, Calendar, DollarSign, Briefcase, TrendingDown, ArrowLeft } from 'lucide-react';
import { DashboardLayout } from '@/components/shared/DashboardLayout';
import { StatCard } from '@/components/shared/StatCard';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { auditApi, dashboardApi, invoicesApi } from '@/lib/api';
import { useAppSelector } from '@/hooks/redux';
import { normalizeRole, hasAnyPermission, hasPermission, PERMISSIONS } from '@/lib/permissions';
import { formatPrice, formatArabicDate } from '@/lib/utils';

interface InvoiceRow {
  _id: string;
  invoiceNumber?: string;
  patient?: { name?: string; user?: { name?: string } };
  total?: number;
  status?: string;
  createdAt?: string;
}

const INVOICE_STATUS: Record<string, string> = {
  draft: 'مسودة',
  issued: 'صادرة',
  partially_paid: 'مدفوعة جزئياً',
  paid: 'مدفوعة',
  cancelled: 'ملغاة',
};

interface AuditRow {
  _id: string;
  action: string;
  resource: string;
  ip?: string;
  createdAt: string;
}

/* the audit log stores machine action names; the dashboard shows what the
   action did in words, and falls back to the stored name for anything new */
const ACTION_LABELS: Record<string, string> = {
  'auth.login': 'تسجيل دخول',
  'auth.logout': 'تسجيل خروج',
  'auth.register': 'حساب جديد',
  'invoice.create': 'إنشاء فاتورة',
  'payment.create': 'تحصيل دفعة',
  'visit.create': 'تسجيل زيارة',
  'patient.create': 'ملف مريض جديد',
  'prescription.create': 'روشتة جديدة',
  'hr.payroll_calculated': 'حساب دورة رواتب',
  'hr.payroll_adjustment_created': 'تسوية راتب',
  'inventory.receive': 'استلام مخزون',
  'procurement.purchase_order_created': 'أمر شراء',
  'user.update': 'تعديل مستخدم',
  'settings.update': 'تعديل إعدادات',
};
const actionLabel = (action: string) => ACTION_LABELS[action] || action;

interface AdminDashboard {
  role: string;
  finance?: {
    todayRevenue: number;
    monthRevenue: number;
    monthExpenses: number;
    netThisMonth: number;
    unpaidSalaries: { count: number; total: number };
  };
  operations: {
    todayAppointments: number;
    totalPatients: number;
    monthNewPatients: number;
    activeDoctors: number;
    awayDoctors: number;
    activeEmployees: number;
  };
}

export default function AdminDashboardPage() {
  const user = useAppSelector((s) => s.auth.user);
  const canSeeFinance = hasAnyPermission(user?.permissions, [PERMISSIONS.FINANCE_VIEW]);
  const [summary, setSummary] = useState<AdminDashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [activity, setActivity] = useState<AuditRow[]>([]);
  const [latestInvoices, setLatestInvoices] = useState<InvoiceRow[]>([]);

  useEffect(() => {
    dashboardApi.getSummary()
      .then((res) => setSummary(res.data.dashboard))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  /* The audit trail is the hospital's own record of what just happened, so the
     dashboard shows the real last actions instead of leaving the space under
     the cards empty. */
  /* the newest invoices the hospital issued, so the money side of the day is
     visible next to the audit trail */
  useEffect(() => {
    if (!hasPermission(user?.permissions, PERMISSIONS.INVOICES_VIEW)) return;
    invoicesApi
      .list({ limit: 5 })
      .then((res) => {
        const body = res.data as { invoices?: InvoiceRow[]; data?: InvoiceRow[] };
        setLatestInvoices((body.invoices ?? body.data ?? []).slice(0, 5));
      })
      .catch(() => {});
  }, [user?.permissions]);

  useEffect(() => {
    if (!hasPermission(user?.permissions, PERMISSIONS.AUDIT_VIEW)) return;
    auditApi
      .getLogs({ limit: 8 })
      .then((res) => setActivity(res.data.logs || []))
      .catch(() => {});
  }, [user?.permissions]);

  return (
    <DashboardLayout allowedRoles={['hospital_admin']}>
      <div className="space-y-8">
        <div>
          <h1 className="text-3xl font-bold">لوحة إدارة المستشفى</h1>
          <p className="text-muted-foreground mt-1">نظرة عامة على أداء المستشفى اليوم</p>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">{[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-32 rounded-xl" />)}</div>
        ) : (
          <>
            {/* Finance cards — only for roles with finance.view */}
            {canSeeFinance && summary?.finance && (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                <StatCard title="إيرادات اليوم" value={formatPrice(summary.finance.todayRevenue)} icon={<DollarSign className="h-6 w-6" />} />
                <StatCard title="إيرادات الشهر" value={formatPrice(summary.finance.monthRevenue)} icon={<TrendingDown className="h-6 w-6" />} />
                <StatCard title="مصروفات الشهر" value={formatPrice(summary.finance.monthExpenses)} icon={<TrendingDown className="h-6 w-6" />} />
                <StatCard title="صافي الشهر" value={formatPrice(summary.finance.netThisMonth)} icon={<DollarSign className="h-6 w-6" />} />
              </div>
            )}

            {/* Operations */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4">
              <StatCard title="مواعيد اليوم" value={summary?.operations.todayAppointments ?? 0} icon={<Calendar className="h-6 w-6" />} />
              <StatCard title="إجمالي المرضى" value={summary?.operations.totalPatients ?? 0} icon={<Users className="h-6 w-6" />} />
              <StatCard title="مرضى جدد (الشهر)" value={summary?.operations.monthNewPatients ?? 0} icon={<UserCheck className="h-6 w-6" />} />
              <StatCard title="أطباء نشطون" value={summary?.operations.activeDoctors ?? 0} icon={<UserCheck className="h-6 w-6" />} />
              <StatCard title="موظفون نشطون" value={summary?.operations.activeEmployees ?? 0} icon={<Briefcase className="h-6 w-6" />} />
            </div>

            {activity.length > 0 && (
              <Card>
                <CardHeader className="flex flex-row items-center justify-between">
                  <CardTitle className="text-base">آخر النشاط</CardTitle>
                  <Link href="/admin/audit-logs"><Button variant="ghost" size="sm">سجل التدقيق <ArrowLeft className="h-4 w-4 mr-1" /></Button></Link>
                </CardHeader>
                <CardContent className="p-0">
                  <table className="w-full text-sm">
                    <thead className="bg-muted/50 text-muted-foreground">
                      <tr>
                        <th className="text-right p-3 font-medium">الوقت</th>
                        <th className="text-right p-3 font-medium">الإجراء</th>
                        <th className="text-right p-3 font-medium">السجل</th>
                        <th className="text-right p-3 font-medium">المصدر</th>
                      </tr>
                    </thead>
                    <tbody>
                      {activity.map((row) => (
                        <tr key={row._id} className="border-t">
                          <td className="p-3 whitespace-nowrap text-muted-foreground">{formatArabicDate(row.createdAt)}</td>
                          <td className="p-3">{actionLabel(row.action)}</td>
                          <td className="p-3 text-muted-foreground">{row.resource}</td>
                          <td className="p-3 text-muted-foreground">{row.ip || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </CardContent>
              </Card>
            )}

            {latestInvoices.length > 0 && (
              <Card>
                <CardHeader><CardTitle className="text-base">آخر الفواتير</CardTitle></CardHeader>
                <CardContent className="p-0">
                  <table className="w-full text-sm">
                    <thead className="bg-muted/50 text-muted-foreground">
                      <tr>
                        <th className="text-right p-3 font-medium">رقم الفاتورة</th>
                        <th className="text-right p-3 font-medium">المريض</th>
                        <th className="text-right p-3 font-medium">الحالة</th>
                        <th className="text-right p-3 font-medium">الإجمالي</th>
                      </tr>
                    </thead>
                    <tbody>
                      {latestInvoices.map((inv) => (
                        <tr key={inv._id} className="border-t">
                          <td className="p-3 font-mono text-xs">{inv.invoiceNumber || '—'}</td>
                          <td className="p-3">{inv.patient?.user?.name || inv.patient?.name || '—'}</td>
                          <td className="p-3 text-muted-foreground">{INVOICE_STATUS[String(inv.status)] || inv.status || '—'}</td>
                          <td className="p-3">{formatPrice(Number(inv.total || 0))}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </CardContent>
              </Card>
            )}

            {(summary?.operations.awayDoctors ?? 0) > 0 && (
              <Link href="/admin/doctors">
                <Card><CardContent className="p-4 text-sm text-muted-foreground">
                  ⛑️ {summary!.operations.awayDoctors} طبيب في إجازة أو موقوف حالياً — مراجعة من صفحة الأطباء
                </CardContent></Card>
              </Link>
            )}
          </>
        )}
      </div>
    </DashboardLayout>
  );
}
