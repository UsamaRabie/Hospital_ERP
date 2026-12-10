'use client';
import { DATE_LOCALE, NUMBER_LOCALE } from '@/lib/format';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { LoadingScreen } from '@/components/shared/LoadingScreen';
import { paymentsApi } from '@/lib/api';
import toast from 'react-hot-toast';
import { Printer, CheckCircle2 } from 'lucide-react';

const methodLabels: Record<string, string> = {
  cash: 'نقدي',
  card: 'بطاقة',
  bank_transfer: 'تحويل بنكي',
  other: 'أخرى',
};

const fmt = (n: number) => Number(n ?? 0).toLocaleString(NUMBER_LOCALE, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

interface Receipt {
  receiptNumber: string;
  hospitalName: string;
  currency: string;
  invoiceNumber?: string;
  patientName: string;
  mrn?: string;
  amountPaid: number;
  method: string;
  receivedAt: string;
  receivedByName?: string;
  remainingBalance?: number;
}

export default function ReceiptPage() {
  const params = useParams<{ paymentId: string }>();
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!params?.paymentId) return;
    paymentsApi.receipt(params.paymentId)
      .then((res) => setReceipt(res.data.receipt))
      .catch((e) => {
        const msg = e?.response?.data?.message || 'تعذر تحميل الإيصال';
        setError(msg);
        toast.error(msg);
      });
  }, [params?.paymentId]);

  if (error) return <p className="p-10 text-center text-destructive">{error}</p>;
  if (!receipt) return <LoadingScreen />;

  return (
    <div className="min-h-screen bg-slate-50 py-10 px-4 print:bg-white print:py-0">
      <div className="max-w-md mx-auto bg-white rounded-xl shadow-sm border p-6 space-y-4 print:shadow-none print:border-0">
        <div className="text-center space-y-1 border-b pb-4">
          <h1 className="text-xl font-bold">{receipt.hospitalName}</h1>
          <p className="text-xs text-muted-foreground">إيصال استلام نقود</p>
          <p className="font-mono text-sm">{receipt.receiptNumber}</p>
        </div>

        <div className="flex items-center gap-2 text-green-600 font-semibold">
          <CheckCircle2 className="h-5 w-5" />
          تم استلام مبلغ {fmt(receipt.amountPaid)} {receipt.currency}
        </div>

        <dl className="text-sm space-y-2">
          <div className="flex justify-between"><dt className="text-muted-foreground">المريض</dt><dd>{receipt.patientName}{receipt.mrn ? ` — ${receipt.mrn}` : ''}</dd></div>
          {receipt.invoiceNumber && (
            <div className="flex justify-between"><dt className="text-muted-foreground">الفاتورة</dt><dd className="font-mono">{receipt.invoiceNumber}</dd></div>
          )}
          <div className="flex justify-between"><dt className="text-muted-foreground">طريقة الدفع</dt><dd>{methodLabels[receipt.method] || receipt.method}</dd></div>
          <div className="flex justify-between"><dt className="text-muted-foreground">التاريخ</dt><dd>{new Date(receipt.receivedAt).toLocaleString(DATE_LOCALE)}</dd></div>
          {receipt.receivedByName && (
            <div className="flex justify-between"><dt className="text-muted-foreground">استلمها</dt><dd>{receipt.receivedByName}</dd></div>
          )}
          {(receipt.remainingBalance ?? 0) > 0 && (
            <div className="flex justify-between text-destructive"><dt>المتبقي على الفاتورة</dt><dd>{fmt(receipt.remainingBalance!)}</dd></div>
          )}
        </dl>

        <p className="text-[10px] text-muted-foreground text-center border-t pt-3">
          هذا الإيصال مستخرج من النظام الإلكتروني ولا يحتاج توقيعاً
        </p>
      </div>

      <div className="max-w-md mx-auto mt-4 print:hidden">
        <Button className="w-full" onClick={() => window.print()}>
          <Printer className="h-4 w-4 ml-1" /> طباعة
        </Button>
      </div>
    </div>
  );
}
