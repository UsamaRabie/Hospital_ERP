'use client';
import { NUMBER_LOCALE } from '@/lib/format';

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { TrendingUp, TrendingDown, Minus } from 'lucide-react';

interface PeriodComparisonProps {
  current: Record<string, number>;
  previous: Record<string, number>;
  change: Record<string, number | null>;
}

const LABELS: Record<string, string> = {
  totalPatients: 'المرضى',
  totalAppointments: 'المواعيد',
  grossRevenue: 'الإيرادات الإجمالية',
  collectedAmount: 'المبالغ المحصلة',
  outstandingReceivables: 'المبالغ المستحقة',
  totalExpenses: 'المصروفات',
  netIncome: 'صافي الدخل',
  totalVisits: 'الزيارات',
  completed: 'المكتملة',
  cancelled: 'المغلقة',
  noShow: 'لم يحضر',
  revenue: 'الإيرادات',
  expenses: 'المصروفات',
};

export default function PeriodComparison({
  current = {},
  previous = {},
  change = {},
}: Partial<PeriodComparisonProps>) {
  /* A period the API could not fill must not take the page down with it. */
  const keys = Object.keys(current ?? {});

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-sm font-medium">مقارنة الفترات</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border/60">
                <th className="text-right py-3 px-3 font-medium text-muted-foreground">المقياس</th>
                <th className="text-right py-3 px-3 font-medium text-muted-foreground">القيمة الحالية</th>
                <th className="text-right py-3 px-3 font-medium text-muted-foreground">القيمة السابقة</th>
                <th className="text-right py-3 px-3 font-medium text-muted-foreground">التغيير</th>
              </tr>
            </thead>
            <tbody>
              {keys.map((key) => {
                const changeVal = change[key];
                return (
                  <tr key={key} className="border-b border-border/30 hover:bg-muted/50">
                    <td className="py-3 px-3 font-medium">{LABELS[key] || key}</td>
                    <td className="py-3 px-3">${(current[key] ?? 0).toLocaleString(NUMBER_LOCALE)}</td>
                    <td className="py-3 px-3 text-muted-foreground">${(previous[key] ?? 0).toLocaleString(NUMBER_LOCALE)}</td>
                    <td className="py-3 px-3">
                      {changeVal == null ? (
                        <Minus className="h-4 w-4 text-muted-foreground" />
                      ) : (
                        <div className="flex items-center gap-1">
                          {changeVal > 0 ? (
                            <TrendingUp className="h-4 w-4 text-medical" />
                          ) : changeVal < 0 ? (
                            <TrendingDown className="h-4 w-4 text-destructive" />
                          ) : (
                            <Minus className="h-4 w-4 text-muted-foreground" />
                          )}
                          <span
                            className={`font-medium ${
                              changeVal > 0
                                ? 'text-medical'
                                : changeVal < 0
                                ? 'text-destructive'
                                : 'text-muted-foreground'
                            }`}
                          >
                            {changeVal > 0 ? '+' : ''}{changeVal.toFixed(1)}%
                          </span>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}
