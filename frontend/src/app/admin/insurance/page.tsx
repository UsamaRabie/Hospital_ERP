'use client';
import { NUMBER_LOCALE } from '@/lib/format';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import { useCallback, useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { insuranceApi } from '@/lib/api';
import { Shield, FileText, CheckCircle, XCircle, Clock } from 'lucide-react';
import Link from 'next/link';

/* GET /insurance/reports/summary returns claim counts and the billed/approved/
   rejected amounts plus the responsibility split. Company and policy counts are
   not in that payload, so they are not shown as numbers here. */
interface SummaryData {
  totalClaims: number;
  totalBilled: number;
  totalApproved: number;
  totalRejected: number;
  patientResponsibility: number;
  insurerResponsibility: number;
  approvalRate: number;
}

const fmt = (n: number | undefined) => Number(n ?? 0).toLocaleString(NUMBER_LOCALE, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function InsuranceDashboardPage() {
  const [summary, setSummary] = useState<SummaryData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    insuranceApi.getSummary()
      .then((r) => setSummary((r.data as { data: SummaryData }).data))
      .catch(() => undefined)
      .finally(() => setLoading(false));
  }, []);

  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'insurance_officer', 'accountant']}>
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
              <Card>
                <CardContent className="p-4 text-center">
                  <CheckCircle className="h-8 w-8 mx-auto mb-2 text-emerald-600" />
                  <p className="text-2xl font-bold">{summary.totalApproved}</p>
                  <p className="text-sm text-muted-foreground">مقبولة</p>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="p-4 text-center">
                  <XCircle className="h-8 w-8 mx-auto mb-2 text-red-500" />
                  <p className="text-2xl font-bold">{summary.totalRejected}</p>
                  <p className="text-sm text-muted-foreground">مرفوضة</p>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="p-4 text-center">
                  <Clock className="h-8 w-8 mx-auto mb-2 text-amber-500" />
                  <p className="text-2xl font-bold">{summary.approvalRate}%</p>
                  <p className="text-sm text-muted-foreground">نسبة الاعتماد</p>
                </CardContent>
              </Card>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Card>
                <CardHeader><CardTitle className="text-base">المبالغ</CardTitle></CardHeader>
                <CardContent className="space-y-3">
                  <div className="flex justify-between items-center"><span className="text-sm text-muted-foreground">إجمالي المطالَب به</span><span className="font-bold font-mono">{fmt(summary.totalBilled)}</span></div>
                  <div className="flex justify-between items-center"><span className="text-sm text-muted-foreground">المعتمد من الشركات</span><span className="font-bold font-mono text-emerald-600">{fmt(summary.totalApproved)}</span></div>
                  <div className="flex justify-between items-center"><span className="text-sm text-muted-foreground">المرفوض</span><span className="font-bold font-mono text-red-600">{fmt(summary.totalRejected)}</span></div>
                </CardContent>
              </Card>
              <Card>
                <CardHeader><CardTitle className="text-base">توزيع المسؤولية</CardTitle></CardHeader>
                <CardContent className="space-y-3">
                  <div className="flex justify-between items-center"><span className="text-sm text-muted-foreground">حصة المريض</span><span className="font-bold font-mono">{fmt(summary.patientResponsibility)}</span></div>
                  <div className="flex justify-between items-center"><span className="text-sm text-muted-foreground">حصة شركة التأمين</span><span className="font-bold font-mono">{fmt(summary.insurerResponsibility)}</span></div>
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
