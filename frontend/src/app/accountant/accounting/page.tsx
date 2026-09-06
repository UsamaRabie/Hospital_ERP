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
    <DashboardLayout allowedRoles={['hospital_admin', 'accountant']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><Calculator className="h-6 w-6 text-primary" /> Ø§Ù„Ù…Ø­Ø§Ø³Ø¨Ø©</h1>
          <p className="text-muted-foreground mt-1 text-sm">Ù†Ø¸Ø±Ø© Ø¹Ø§Ù…Ø© Ø¹Ù„Ù‰ Ø§Ù„Ø­Ø³Ø§Ø¨Ø§Øª ÙˆØ§Ù„Ù‚ÙŠÙˆØ¯ Ø§Ù„ÙŠÙˆÙ…ÙŠØ© ÙˆØ§Ù„ØªÙ‚Ø§Ø±ÙŠØ± Ø§Ù„Ù…Ø§Ù„ÙŠØ©</p>
        </div>

        {loading ? (
          <div className="py-12 text-center text-muted-foreground">Ø¬Ø§Ø±Ù Ø§Ù„ØªØ­Ù…ÙŠÙ„...</div>
        ) : data ? (
          <>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <Link href="/accountant/accounting/accounts">
                <Card className="hover:bg-muted/40 transition-colors cursor-pointer">
                  <CardContent className="p-4 text-center">
                    <BookOpen className="h-8 w-8 mx-auto mb-2 text-blue-500" />
                    <p className="text-2xl font-bold">{data.totalAccounts}</p>
                    <p className="text-sm text-muted-foreground">Ø¯Ù„ÙŠÙ„ Ø§Ù„Ø­Ø³Ø§Ø¨Ø§Øª</p>
                  </CardContent>
                </Card>
              </Link>
              <Link href="/accountant/accounting/journals">
                <Card className="hover:bg-muted/40 transition-colors cursor-pointer">
                  <CardContent className="p-4 text-center">
                    <FileText className="h-8 w-8 mx-auto mb-2 text-primary" />
                    <p className="text-2xl font-bold">{data.postedJournals}</p>
                    <p className="text-sm text-muted-foreground">Ù‚ÙŠÙˆØ¯ Ù…Ø±Ø­Ù‘Ù„Ø©</p>
                  </CardContent>
                </Card>
              </Link>
              <Link href="/accountant/accounting/journals">
                <Card className="hover:bg-muted/40 transition-colors cursor-pointer">
                  <CardContent className="p-4 text-center">
                    <FileText className="h-8 w-8 mx-auto mb-2 text-amber-500" />
                    <p className="text-2xl font-bold">{data.draftJournals}</p>
                    <p className="text-sm text-muted-foreground">Ù‚ÙŠÙˆØ¯ Ù…Ø³ÙˆØ¯Ø©</p>
                  </CardContent>
                </Card>
              </Link>
              <Card>
                <CardContent className="p-4 text-center">
                  <Calendar className="h-8 w-8 mx-auto mb-2 text-emerald-500" />
                  <p className="text-lg font-bold">{data.currentPeriod || 'â€”'}</p>
                  <p className="text-sm text-muted-foreground">Ø§Ù„ÙØªØ±Ø© Ø§Ù„Ø­Ø§Ù„ÙŠØ©</p>
                </CardContent>
              </Card>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Card>
                <CardHeader><CardTitle className="text-base">Ø§Ù„Ø£ØµÙˆÙ„ ÙˆØ§Ù„Ø®ØµÙˆÙ…</CardTitle></CardHeader>
                <CardContent className="space-y-3">
                  <div className="flex justify-between items-center"><span className="text-sm flex items-center gap-2"><Landmark className="h-4 w-4 text-blue-500" /> Ø§Ù„Ø£ØµÙˆÙ„</span><span className="font-bold font-mono">{data.totalAssets.toLocaleString('ar-EG')}</span></div>
                  <div className="flex justify-between items-center"><span className="text-sm flex items-center gap-2"><Landmark className="h-4 w-4 text-red-500" /> Ø§Ù„Ø®ØµÙˆÙ…</span><span className="font-bold font-mono">{data.totalLiabilities.toLocaleString('ar-EG')}</span></div>
                  <div className="flex justify-between items-center"><span className="text-sm flex items-center gap-2"><Landmark className="h-4 w-4 text-emerald-500" /> Ø­Ù‚ÙˆÙ‚ Ø§Ù„Ù…Ù„ÙƒÙŠØ©</span><span className="font-bold font-mono">{data.totalEquity.toLocaleString('ar-EG')}</span></div>
                </CardContent>
              </Card>
              <Card>
                <CardHeader><CardTitle className="text-base">Ø§Ù„Ø¥ÙŠØ±Ø§Ø¯Ø§Øª ÙˆØ§Ù„Ù…ØµØ±ÙˆÙØ§Øª</CardTitle></CardHeader>
                <CardContent className="space-y-3">
                  <div className="flex justify-between items-center"><span className="text-sm flex items-center gap-2"><TrendingUp className="h-4 w-4 text-emerald-500" /> Ø§Ù„Ø¥ÙŠØ±Ø§Ø¯Ø§Øª</span><span className="font-bold font-mono">{data.totalRevenue.toLocaleString('ar-EG')}</span></div>
                  <div className="flex justify-between items-center"><span className="text-sm flex items-center gap-2"><TrendingUp className="h-4 w-4 text-red-500" /> Ø§Ù„Ù…ØµØ±ÙˆÙØ§Øª</span><span className="font-bold font-mono">{data.totalExpense.toLocaleString('ar-EG')}</span></div>
                  <div className="flex justify-between items-center border-t pt-2"><span className="text-sm font-bold">ØµØ§ÙÙŠ Ø§Ù„Ø¯Ø®Ù„</span><span className={`font-bold font-mono ${data.netIncome >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>{data.netIncome.toLocaleString('ar-EG')}</span></div>
                </CardContent>
              </Card>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <Link href="/accountant/accounting/accounts" className="block"><Card className="hover:bg-muted/40 transition-colors cursor-pointer"><CardContent className="p-4 text-center text-sm font-medium">Ø¯Ù„ÙŠÙ„ Ø§Ù„Ø­Ø³Ø§Ø¨Ø§Øª</CardContent></Card></Link>
              <Link href="/accountant/accounting/journals" className="block"><Card className="hover:bg-muted/40 transition-colors cursor-pointer"><CardContent className="p-4 text-center text-sm font-medium">Ø§Ù„Ù‚ÙŠÙˆØ¯ Ø§Ù„ÙŠÙˆÙ…ÙŠØ©</CardContent></Card></Link>
              <Link href="/accountant/accounting/periods" className="block"><Card className="hover:bg-muted/40 transition-colors cursor-pointer"><CardContent className="p-4 text-center text-sm font-medium">Ø§Ù„ÙØªØ±Ø§Øª Ø§Ù„Ù…Ø­Ø§Ø³Ø¨ÙŠØ©</CardContent></Card></Link>
              <Link href="/accountant/accounting/reports/trial-balance" className="block"><Card className="hover:bg-muted/40 transition-colors cursor-pointer"><CardContent className="p-4 text-center text-sm font-medium">Ù…ÙŠØ²Ø§Ù† Ø§Ù„Ù…Ø±Ø§Ø¬Ø¹Ø©</CardContent></Card></Link>
              <Link href="/accountant/accounting/reports/general-ledger" className="block"><Card className="hover:bg-muted/40 transition-colors cursor-pointer"><CardContent className="p-4 text-center text-sm font-medium">Ø¯ÙØªØ± Ø§Ù„Ø£Ø³ØªØ§Ø°</CardContent></Card></Link>
              <Link href="/accountant/accounting/reports/profit-loss" className="block"><Card className="hover:bg-muted/40 transition-colors cursor-pointer"><CardContent className="p-4 text-center text-sm font-medium">Ù‚Ø§Ø¦Ù…Ø© Ø§Ù„Ø¯Ø®Ù„</CardContent></Card></Link>
              <Link href="/accountant/accounting/reports/balance-sheet" className="block"><Card className="hover:bg-muted/40 transition-colors cursor-pointer"><CardContent className="p-4 text-center text-sm font-medium">Ø§Ù„Ù…ÙŠØ²Ø§Ù†ÙŠØ© Ø§Ù„Ø¹Ù…ÙˆÙ…ÙŠØ©</CardContent></Card></Link>
              <Link href="/accountant/accounting/reports/ar" className="block"><Card className="hover:bg-muted/40 transition-colors cursor-pointer"><CardContent className="p-4 text-center text-sm font-medium">Ø§Ù„Ù…Ø¯ÙŠÙ†ÙˆÙ†</CardContent></Card></Link>
            </div>
          </>
        ) : (
          <div className="py-12 text-center text-muted-foreground">Ù„Ø§ ØªÙˆØ¬Ø¯ Ø¨ÙŠØ§Ù†Ø§Øª</div>
        )}
      </div>
    </DashboardLayout>
  );
}
