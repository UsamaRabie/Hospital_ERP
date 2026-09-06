'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import { useCallback, useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { accountingApi } from '@/lib/api';
import { Calculator, BookOpen, FileText, Calendar, Scale, Book, TrendingUp, Landmark, UserCheck, UserX } from 'lucide-react';
import Link from 'next/link';

interface DashboardData {
  totalAccounts: number;
  activeAccounts: number;
  draftJournals: number;
  postedJournals: number;
  currentPeriod: string | null;
  totalAssets: number;
  totalLiabilities: number;
  totalEquity: number;
  totalRevenue: number;
  totalExpense: number;
  netIncome: number;
}

export default function AccountingDashboardPage() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    accountingApi.getDashboard()
      .then((r) => setData(r.data as DashboardData))
      .catch(() => undefined)
      .finally(() => setLoading(false));
  }, []);

  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'admin', 'accountant']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><Calculator className="h-6 w-6 text-primary" /> المحاسبة</h1>
          <p className="text-muted-foreground mt-1 text-sm">نظرة عامة على الحسابات والقيود اليومية والتقارير المالية</p>
        </div>

        {loading ? (
          <div className="py-12 text-center text-muted-foreground">جارٍ التحميل...</div>
        ) : data ? (
          <>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <Link href="/accountant/accounting/accounts">
                <Card className="hover:bg-muted/40 transition-colors cursor-pointer">
                  <CardContent className="p-4 text-center">
                    <BookOpen className="h-8 w-8 mx-auto mb-2 text-blue-500" />
                    <p className="text-2xl font-bold">{data.totalAccounts}</p>
                    <p className="text-sm text-muted-foreground">دليل الحسابات</p>
                  </CardContent>
                </Card>
              </Link>
              <Link href="/accountant/accounting/journals">
                <Card className="hover:bg-muted/40 transition-colors cursor-pointer">
                  <CardContent className="p-4 text-center">
                    <FileText className="h-8 w-8 mx-auto mb-2 text-primary" />
                    <p className="text-2xl font-bold">{data.postedJournals}</p>
                    <p className="text-sm text-muted-foreground">قيود مرحّلة</p>
                  </CardContent>
                </Card>
              </Link>
              <Link href="/accountant/accounting/journals">
                <Card className="hover:bg-muted/40 transition-colors cursor-pointer">
                  <CardContent className="p-4 text-center">
                    <FileText className="h-8 w-8 mx-auto mb-2 text-amber-500" />
                    <p className="text-2xl font-bold">{data.draftJournals}</p>
                    <p className="text-sm text-muted-foreground">قيود مسودة</p>
                  </CardContent>
                </Card>
              </Link>
              <Card>
                <CardContent className="p-4 text-center">
                  <Calendar className="h-8 w-8 mx-auto mb-2 text-emerald-500" />
                  <p className="text-lg font-bold">{data.currentPeriod || '—'}</p>
                  <p className="text-sm text-muted-foreground">الفترة الحالية</p>
                </CardContent>
              </Card>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Card>
                <CardHeader><CardTitle className="text-base">الأصول والخصوم</CardTitle></CardHeader>
                <CardContent className="space-y-3">
                  <div className="flex justify-between items-center"><span className="text-sm flex items-center gap-2"><Landmark className="h-4 w-4 text-blue-500" /> الأصول</span><span className="font-bold font-mono">{data.totalAssets.toLocaleString('ar-EG')}</span></div>
                  <div className="flex justify-between items-center"><span className="text-sm flex items-center gap-2"><Landmark className="h-4 w-4 text-red-500" /> الخصوم</span><span className="font-bold font-mono">{data.totalLiabilities.toLocaleString('ar-EG')}</span></div>
                  <div className="flex justify-between items-center"><span className="text-sm flex items-center gap-2"><Landmark className="h-4 w-4 text-emerald-500" /> حقوق الملكية</span><span className="font-bold font-mono">{data.totalEquity.toLocaleString('ar-EG')}</span></div>
                </CardContent>
              </Card>
              <Card>
                <CardHeader><CardTitle className="text-base">الإيرادات والمصروفات</CardTitle></CardHeader>
                <CardContent className="space-y-3">
                  <div className="flex justify-between items-center"><span className="text-sm flex items-center gap-2"><TrendingUp className="h-4 w-4 text-emerald-500" /> الإيرادات</span><span className="font-bold font-mono">{data.totalRevenue.toLocaleString('ar-EG')}</span></div>
                  <div className="flex justify-between items-center"><span className="text-sm flex items-center gap-2"><TrendingUp className="h-4 w-4 text-red-500" /> المصروفات</span><span className="font-bold font-mono">{data.totalExpense.toLocaleString('ar-EG')}</span></div>
                  <div className="flex justify-between items-center border-t pt-2"><span className="text-sm font-bold">صافي الدخل</span><span className={`font-bold font-mono ${data.netIncome >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>{data.netIncome.toLocaleString('ar-EG')}</span></div>
                </CardContent>
              </Card>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <Link href="/accountant/accounting/accounts" className="block"><Card className="hover:bg-muted/40 transition-colors cursor-pointer"><CardContent className="p-4 text-center text-sm font-medium">دليل الحسابات</CardContent></Card></Link>
              <Link href="/accountant/accounting/journals" className="block"><Card className="hover:bg-muted/40 transition-colors cursor-pointer"><CardContent className="p-4 text-center text-sm font-medium">القيود اليومية</CardContent></Card></Link>
              <Link href="/accountant/accounting/periods" className="block"><Card className="hover:bg-muted/40 transition-colors cursor-pointer"><CardContent className="p-4 text-center text-sm font-medium">الفترات المحاسبية</CardContent></Card></Link>
              <Link href="/accountant/accounting/reports/trial-balance" className="block"><Card className="hover:bg-muted/40 transition-colors cursor-pointer"><CardContent className="p-4 text-center text-sm font-medium">ميزان المراجعة</CardContent></Card></Link>
              <Link href="/accountant/accounting/reports/general-ledger" className="block"><Card className="hover:bg-muted/40 transition-colors cursor-pointer"><CardContent className="p-4 text-center text-sm font-medium">دفتر الأستاذ</CardContent></Card></Link>
              <Link href="/accountant/accounting/reports/profit-loss" className="block"><Card className="hover:bg-muted/40 transition-colors cursor-pointer"><CardContent className="p-4 text-center text-sm font-medium">قائمة الدخل</CardContent></Card></Link>
              <Link href="/accountant/accounting/reports/balance-sheet" className="block"><Card className="hover:bg-muted/40 transition-colors cursor-pointer"><CardContent className="p-4 text-center text-sm font-medium">الميزانية العمومية</CardContent></Card></Link>
              <Link href="/accountant/accounting/reports/ar" className="block"><Card className="hover:bg-muted/40 transition-colors cursor-pointer"><CardContent className="p-4 text-center text-sm font-medium">المدينون</CardContent></Card></Link>
            </div>
          </>
        ) : (
          <div className="py-12 text-center text-muted-foreground">لا توجد بيانات</div>
        )}
      </div>
    </DashboardLayout>
  );
}
