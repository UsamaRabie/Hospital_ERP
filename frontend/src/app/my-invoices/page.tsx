'use client';
import { DATE_LOCALE, NUMBER_LOCALE } from '@/lib/format';

import { useCallback, useEffect, useState } from 'react';
import { DashboardLayout } from '@/components/shared/DashboardLayout';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import Pagination, { PaginationState } from '@/components/shared/Pagination';
import { invoicesApi, paymentsApi } from '@/lib/api';
import toast from 'react-hot-toast';
import { FileText, ReceiptText } from 'lucide-react';

const statusLabels: Record<string, string> = {
  draft: 'مسودة',
  issued: 'صادرة',
  partially_paid: 'مدفوعة جزئياً',
  paid: 'مدفوعة',
  cancelled: 'ملغاة',
};

const methodLabels: Record<string, string> = {
  cash: 'نقدي',
  card: 'بطاقة',
  bank_transfer: 'تحويل بنكي',
  other: 'أخرى',
};

const fmt = (n: number) => Number(n ?? 0).toLocaleString(NUMBER_LOCALE, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function MyInvoicesPage() {
  const [invoices, setInvoices] = useState<Array<{
    _id: string; invoiceNumber: string; status: string; total: number;
    amountPaid: number; balance: number; createdAt: string;
    items: Array<{ serviceName: string; quantity: number; total: number }>;
  }>>([]);
  const [payments, setPayments] = useState<Array<{ _id: string; paymentNumber: string; amount: number; method: string; receivedAt: string }>>([]);
  const [pagination, setPagination] = useState<PaginationState>({ page: 1, pages: 1, total: 0 });
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);

  const load = useCallback(() => {
    setLoading(true);
    Promise.all([
      invoicesApi.myInvoices({ page, limit: 10 }),
      paymentsApi.myPayments({ limit: 5 }).catch(() => ({ data: { payments: [] } })),
    ])
      .then(([invRes, payRes]) => {
        setInvoices(invRes.data.invoices || []);
        setPagination({
          page: invRes.data.pagination?.page || page,
          pages: invRes.data.pagination?.pages || 1,
          total: invRes.data.pagination?.total || 0,
        });
        setPayments(payRes.data.payments || []);
      })
      .catch(() => toast.error('تعذر تحميل الفواتير'))
      .finally(() => setLoading(false));
  }, [page]);

  useEffect(() => { load(); }, [load]);

  return (
    <DashboardLayout allowedRoles={['patient']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><FileText className="h-6 w-6 text-primary" /> فواتيري</h1>
          <p className="text-muted-foreground mt-1 text-sm">فواتير زياراتك ومدفوعاتك</p>
        </div>

        {loading && <p className="text-muted-foreground">...جاري التحميل</p>}

        {!loading && invoices.length === 0 && (
          <Card><CardContent className="p-8 text-center text-muted-foreground">لا توجد فواتير بعد</CardContent></Card>
        )}

        {invoices.map((inv) => (
          <Card key={inv._id}>
            <CardContent className="p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <span className="font-mono text-sm">{inv.invoiceNumber}</span>
                <span className="text-xs text-muted-foreground">{new Date(inv.createdAt).toLocaleDateString(DATE_LOCALE)}</span>
                <Badge variant={inv.status === 'paid' ? 'default' : 'secondary'}>{statusLabels[inv.status] || inv.status}</Badge>
              </div>
              <ul className="text-sm space-y-1 mb-3">
                {inv.items.map((it, i) => (
                  <li key={i} className="flex justify-between border-b pb-1">
                    <span>{it.serviceName} ×{it.quantity}</span>
                    <span>{fmt(it.total)}</span>
                  </li>
                ))}
              </ul>
              <div className="flex flex-wrap justify-between gap-3 text-sm">
                <span>الإجمالي: <b>{fmt(inv.total)}</b></span>
                <span>المدفوع: {fmt(inv.amountPaid)}</span>
                {inv.balance > 0 && <span className="text-destructive font-semibold">المتبقي: {fmt(inv.balance)}</span>}
              </div>
            </CardContent>
          </Card>
        ))}

        {payments.length > 0 && (
          <Card>
            <CardContent className="p-4">
              <p className="font-semibold text-sm mb-3 flex items-center gap-1"><ReceiptText className="h-4 w-4" /> آخر مدفوعاتك</p>
              <ul className="text-sm space-y-2">
                {payments.map((p) => (
                  <li key={p._id} className="flex flex-wrap items-center justify-between gap-2 border-b pb-2 last:border-0">
                    <span className="font-mono">{p.paymentNumber}</span>
                    <span>{methodLabels[p.method] || p.method}</span>
                    <span>{fmt(p.amount)}</span>
                    <a className="text-primary underline text-xs" href={`/receipts/${p._id}`} target="_blank">عرض الإيصال</a>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        )}

        <Pagination {...pagination} onChange={setPage} label="فاتورة" />
      </div>
    </DashboardLayout>
  );
}
