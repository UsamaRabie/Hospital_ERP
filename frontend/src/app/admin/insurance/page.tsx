'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import { useCallback, useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { insuranceApi } from '@/lib/api';
import { Shield, FileText, Building2, CreditCard, CheckCircle, XCircle, Clock } from 'lucide-react';
import Link from 'next/link';

interface SummaryData {
  totalClaims: number;
  pendingClaims: number;
  approvedClaims: number;
  rejectedClaims: number;
  paidClaims: number;
  totalClaimedAmount: number;
  totalPaidAmount: number;
  totalCompanies: number;
  totalPolicies: number;
}

export default function InsuranceDashboardPage() {
  const [summary, setSummary] = useState<SummaryData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    insuranceApi.getSummary()
      .then((r) => setSummary(r.data as SummaryData))
      .catch(() => undefined)
      .finally(() => setLoading(false));
  }, []);

  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'admin', 'insurance_officer', 'accountant']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><Shield className="h-6 w-6 text-primary" /> إدارة التأمين والمطالبات</h1>
          <p className="text-muted-foreground mt-1 text-sm">نظرة عامة على شركات التأمين والمطالبات</p>
        </div>

        {loading ? (
          <div className="py-12 text-center text-muted-foreground">جارٍ التحميل...</div>
        ) : summary ? (
          <>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <Link href="/admin/insurance/claims">
                <Card className="hover:bg-muted/40 transition-colors cursor-pointer">
                  <CardContent className="p-4 text-center">
                    <FileText className="h-8 w-8 mx-auto mb-2 text-primary" />
                    <p className="text-2xl font-bold">{summary.totalClaims}</p>
                    <p className="text-sm text-muted-foreground">إجمالي المطالبات</p>
                  </CardContent>
                </Card>
              </Link>
              <Link href="/admin/insurance/companies">
                <Card className="hover:bg-muted/40 transition-colors cursor-pointer">
                  <CardContent className="p-4 text-center">
                    <Building2 className="h-8 w-8 mx-auto mb-2 text-blue-500" />
                    <p className="text-2xl font-bold">{summary.totalCompanies}</p>
                    <p className="text-sm text-muted-foreground">شركات التأمين</p>
                  </CardContent>
                </Card>
              </Link>
              <Link href="/admin/insurance/policies">
                <Card className="hover:bg-muted/40 transition-colors cursor-pointer">
                  <CardContent className="p-4 text-center">
                    <CreditCard className="h-8 w-8 mx-auto mb-2 text-emerald-500" />
                    <p className="text-2xl font-bold">{summary.totalPolicies}</p>
                    <p className="text-sm text-muted-foreground">البوليصات النشطة</p>
                  </CardContent>
                </Card>
              </Link>
              <Card>
                <CardContent className="p-4 text-center">
                  <CheckCircle className="h-8 w-8 mx-auto mb-2 text-emerald-600" />
                  <p className="text-2xl font-bold">{summary.paidClaims}</p>
                  <p className="text-sm text-muted-foreground">مدفوعة</p>
                </CardContent>
              </Card>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Card>
                <CardHeader><CardTitle className="text-base">حالة المطالبات</CardTitle></CardHeader>
                <CardContent className="space-y-3">
                  <div className="flex justify-between items-center"><span className="text-sm flex items-center gap-2"><Clock className="h-4 w-4 text-amber-500" /> قيد المراجعة</span><Badge variant="secondary">{summary.pendingClaims}</Badge></div>
                  <div className="flex justify-between items-center"><span className="text-sm flex items-center gap-2"><CheckCircle className="h-4 w-4 text-emerald-500" /> مقبولة</span><Badge variant="default">{summary.approvedClaims}</Badge></div>
                  <div className="flex justify-between items-center"><span className="text-sm flex items-center gap-2"><XCircle className="h-4 w-4 text-red-500" /> مرفوضة</span><Badge variant="destructive">{summary.rejectedClaims}</Badge></div>
                  <div className="flex justify-between items-center"><span className="text-sm flex items-center gap-2"><CheckCircle className="h-4 w-4 text-primary" /> مدفوعة</span><Badge variant="default">{summary.paidClaims}</Badge></div>
                </CardContent>
              </Card>
              <Card>
                <CardHeader><CardTitle className="text-base">المبالغ</CardTitle></CardHeader>
                <CardContent className="space-y-3">
                  <div className="flex justify-between items-center"><span className="text-sm text-muted-foreground">إجمالي المطالب</span><span className="font-bold">{summary.totalClaimedAmount.toLocaleString('ar-EG')}</span></div>
                  <div className="flex justify-between items-center"><span className="text-sm text-muted-foreground">إجمالي المدفوع</span><span className="font-bold text-emerald-600">{summary.totalPaidAmount.toLocaleString('ar-EG')}</span></div>
                  <div className="flex justify-between items-center"><span className="text-sm text-muted-foreground">الفرق</span><span className="font-bold text-primary">{(summary.totalClaimedAmount - summary.totalPaidAmount).toLocaleString('ar-EG')}</span></div>
                </CardContent>
              </Card>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <Link href="/admin/insurance/companies" className="block">
                <Card className="hover:bg-muted/40 transition-colors cursor-pointer"><CardContent className="p-4 text-center text-sm font-medium">شركات التأمين</CardContent></Card>
              </Link>
              <Link href="/admin/insurance/plans" className="block">
                <Card className="hover:bg-muted/40 transition-colors cursor-pointer"><CardContent className="p-4 text-center text-sm font-medium">الخطط التأمينية</CardContent></Card>
              </Link>
              <Link href="/admin/insurance/policies" className="block">
                <Card className="hover:bg-muted/40 transition-colors cursor-pointer"><CardContent className="p-4 text-center text-sm font-medium">بوليصات التأمين</CardContent></Card>
              </Link>
              <Link href="/admin/insurance/claims" className="block">
                <Card className="hover:bg-muted/40 transition-colors cursor-pointer"><CardContent className="p-4 text-center text-sm font-medium">المطالبات</CardContent></Card>
              </Link>
            </div>
          </>
        ) : (
          <div className="py-12 text-center text-muted-foreground">لا توجد بيانات</div>
        )}
      </div>
    </DashboardLayout>
  );
}
