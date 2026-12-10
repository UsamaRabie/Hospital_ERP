'use client';
import { NUMBER_LOCALE } from '@/lib/format';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import { useCallback, useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { accountingApi } from '@/lib/api';
import { Calculator, BookOpen, FileText, Calendar, Scale, TrendingUp, Landmark } from 'lucide-react';

import Link from 'next/link';

const fmt = (n: number) => Number(n ?? 0).toLocaleString(NUMBER_LOCALE, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/* GET /accounting/reports/dashboard returns today's posted movement, the open
   period, the active account count and the draft count. The balance-sheet and
   profit figures live on their own report pages, not here. */
interface DashboardData {
  today: { totalDebit: number; totalCredit: number; journalCount: number };
  currentPeriod: { year: number; month: number; status: string } | null;
  accountCount: number;
  draftJournals: number;
}

const periodLabel = (p: DashboardData['currentPeriod']) =>
  p ? `${p.year}/${String(p.month).padStart(2, '0')}` : '—';

export default function AccountingDashboardPage() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    accountingApi.getDashboard()
      .then((r) => setData((r.data as { data: DashboardData }).data))
      .catch(() => undefined)
      .finally(() => setLoading(false));
  }, []);

  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'accountant']}>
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
                    <p className="text-2xl font-bold">{data.accountCount}</p>
                    <p className="text-sm text-muted-foreground">حسابات نشطة</p>
                  </CardContent>
                </Card>
              </Link>
              <Link href="/accountant/accounting/journals">
                <Card className="hover:bg-muted/40 transition-colors cursor-pointer">
                  <CardContent className="p-4 text-center">
                    <FileText className="h-8 w-8 mx-auto mb-2 text-primary" />
                    <p className="text-2xl font-bold">{data.today.journalCount}</p>
                    <p className="text-sm text-muted-foreground">قيود مرحّلة اليوم</p>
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
                  <p className="text-lg font-bold">{periodLabel(data.currentPeriod)}</p>
                  <p className="text-sm text-muted-foreground">الفترة الحالية</p>
                </CardContent>
              </Card>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Card>
                <CardHeader><CardTitle className="text-base">حركة اليوم</CardTitle></CardHeader>
                <CardContent className="space-y-3">
                  <div className="flex justify-between items-center"><span className="text-sm flex items-center gap-2"><Landmark className="h-4 w-4 text-blue-500" /> مدين</span><span className="font-bold font-mono">{fmt(data.today.totalDebit)}</span></div>
                  <div className="flex justify-between items-center"><span className="text-sm flex items-center gap-2"><Landmark className="h-4 w-4 text-red-500" /> دائن</span><span className="font-bold font-mono">{fmt(data.today.totalCredit)}</span></div>
                  <div className="flex justify-between items-center border-t pt-2"><span className="text-sm font-bold">عدد القيود المرحّلة</span><span className="font-bold font-mono">{data.today.journalCount}</span></div>
                </CardContent>
              </Card>
              <Card>
                <CardHeader><CardTitle className="text-base">التقارير المالية</CardTitle></CardHeader>
                <CardContent className="space-y-2">
                  <Link href="/accountant/accounting/reports/profit-loss" className="flex justify-between items-center text-sm hover:text-primary"><span className="flex items-center gap-2"><TrendingUp className="h-4 w-4 text-emerald-500" /> قائمة الدخل</span><span className="text-muted-foreground">عرض</span></Link>
                  <Link href="/accountant/accounting/reports/balance-sheet" className="flex justify-between items-center text-sm hover:text-primary"><span className="flex items-center gap-2"><Scale className="h-4 w-4 text-blue-500" /> الميزانية العمومية</span><span className="text-muted-foreground">عرض</span></Link>
                  <Link href="/accountant/accounting/reports/trial-balance" className="flex justify-between items-center text-sm hover:text-primary"><span className="flex items-center gap-2"><FileText className="h-4 w-4 text-amber-500" /> ميزان المراجعة</span><span className="text-muted-foreground">عرض</span></Link>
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
