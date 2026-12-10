'use client';
import { DATE_LOCALE } from '@/lib/format';

import { useCallback, useEffect, useState } from 'react';
import { DashboardLayout } from '@/components/shared/DashboardLayout';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import Pagination, { PaginationState } from '@/components/shared/Pagination';
import { diagnosticsApi } from '@/lib/api';
import toast from 'react-hot-toast';
import { ClipboardList } from 'lucide-react';

interface ResultRow {
  orderId: string;
  domain: 'lab' | 'radiology';
  orderNumber: string;
  testNames: string[];
  resultStatus: string;
  version: number;
  finalizedAt?: string;
}

interface ResultDetail {
  orderId: string;
  domain: string;
  orderNumber: string;
  tests: Array<{ code: string; name: string }>;
  status: string;
  version: number;
  finalizedAt?: string;
  values: Array<{ name: string; valueNumeric?: number; valueText?: string; unit?: string; refLow?: number; refHigh?: number; flag?: string }>;
  findings?: string;
  impression?: string;
  reportText?: string;
  amendmentReason?: string;
  doctorNotes?: string;
}

const FLAG_STYLES: Record<string, string> = {
  normal: 'bg-green-100 text-green-800',
  low: 'bg-amber-100 text-amber-800',
  high: 'bg-orange-100 text-orange-800',
  critical: 'bg-red-100 text-red-800',
  abnormal: 'bg-purple-100 text-purple-800',
};

export default function MyResultsPage() {
  const [rows, setRows] = useState<ResultRow[]>([]);
  const [pagination, setPagination] = useState<PaginationState>({ page: 1, pages: 1, total: 0 });
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [detail, setDetail] = useState<ResultDetail | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    diagnosticsApi.myResults({ page, limit: 10 })
      .then((res) => {
        setRows(res.data.results || []);
        setPagination({
          page: res.data.pagination?.page || page,
          pages: res.data.pagination?.pages || 1,
          total: res.data.pagination?.total || 0,
        });
      })
      .catch(() => toast.error('تعذر تحميل النتائج'))
      .finally(() => setLoading(false));
  }, [page]);

  useEffect(() => {
    load();
  }, [load]);

  const openDetail = async (id: string) => {
    try {
      const res = await diagnosticsApi.myResult(id);
      setDetail(res.data.result);
    } catch {
      /* interceptor */
    }
  };

  return (
    <DashboardLayout allowedRoles={['patient']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><ClipboardList className="h-6 w-6 text-primary" /> نتائج فحوصاتي</h1>
          <p className="text-muted-foreground mt-1 text-sm">نتائج التحاليل والأشعة المعتمدة من المختبر والأشعة</p>
        </div>

        {loading && <p className="text-muted-foreground">...جاري التحميل</p>}
        {!loading && rows.length === 0 && (
          <div className="rounded-lg border p-8 text-center text-muted-foreground">لا توجد نتائج معتمدة بعد</div>
        )}

        {rows.map((r) => (
          <div key={r.orderId} className="rounded-lg border p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <span className="font-mono text-sm">{r.orderNumber}</span>
              <Badge variant={r.resultStatus === 'amended' ? 'secondary' : 'default'}>
                {r.resultStatus === 'amended' ? `معدلة (نسخة ${r.version})` : 'نهائية'}
              </Badge>
            </div>
            <p className="text-sm mb-1">{r.testNames.join('، ')}</p>
            <div className="flex items-center justify-between">
              <span className="text-xs text-muted-foreground">{r.finalizedAt && new Date(r.finalizedAt).toLocaleDateString(DATE_LOCALE)}</span>
              <Button size="sm" variant="outline" onClick={() => openDetail(r.orderId)}>عرض النتيجة</Button>
            </div>

            {detail?.orderId === r.orderId && (
              <div className="mt-4 border-t pt-3 space-y-3 text-sm">
                {detail.values && detail.values.length > 0 ? (
                  <table className="w-full">
                    <thead className="text-muted-foreground border-b text-xs">
                      <tr><th className="p-1.5 text-right">الفحص</th><th className="p-1.5 text-right">قيمتك</th><th className="p-1.5 text-right">الوحدة</th><th className="p-1.5 text-right">المعدل الطبيعي</th></tr>
                    </thead>
                    <tbody>
                      {detail.values.map((v, i) => (
                        <tr key={i} className="border-b last:border-0">
                          <td className="p-1.5">{v.name}</td>
                          <td className="p-1.5 font-semibold">
                            {v.valueNumeric ?? v.valueText ?? '—'}
                            {v.flag && v.flag !== 'normal' && (
                              <span className={`mr-2 px-2 py-0.5 rounded-full text-xs ${FLAG_STYLES[v.flag] || ''}`}>
                                {{ low: 'منخفض', high: 'مرتفع', critical: 'حرج', abnormal: 'غير طبيعي' }[v.flag]}
                              </span>
                            )}
                          </td>
                          <td className="p-1.5">{v.unit || '—'}</td>
                          <td className="p-1.5">{v.refLow != null || v.refHigh != null ? `${v.refLow ?? ''} - ${v.refHigh ?? ''}` : '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : (
                  <div className="space-y-1">
                    <p><b>الموجودات:</b> {detail.findings}</p>
                    {detail.impression && <p><b>الانطباع:</b> {detail.impression}</p>}
                    {detail.reportText && <p className="whitespace-pre-line"><b>التقرير:</b> {detail.reportText}</p>}
                  </div>
                )}
                {detail.amendmentReason && <p className="text-xs text-muted-foreground">سبب آخر تعديل: {detail.amendmentReason}</p>}
                {detail.doctorNotes && <p className="rounded-md bg-muted p-2"><b>ملاحظات طبيبك:</b> {detail.doctorNotes}</p>}
                <button className="text-xs underline text-primary" onClick={() => setDetail(null)}>إغلاق</button>
              </div>
            )}
          </div>
        ))}

        <Pagination {...pagination} onChange={setPage} label="نتيجة" />
      </div>
    </DashboardLayout>
  );
}
