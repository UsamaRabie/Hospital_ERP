'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Stethoscope, CheckCircle, AlertCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { authApi } from '@/lib/api';

function VerifyEmailInner() {
  const searchParams = useSearchParams();
  const token = searchParams.get('token') || '';
  const [state, setState] = useState<'loading' | 'ok' | 'error'>('loading');
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!token) {
      setState('error');
      setMessage('رابط التأكيد غير صالح.');
      return;
    }
    authApi
      .verifyEmail({ token })
      .then((res) => {
        setState('ok');
        setMessage(res.data?.message || 'تم تأكيد البريد الإلكتروني.');
      })
      .catch((err) => {
        setState('error');
        setMessage(err?.response?.data?.message || 'تعذر تأكيد البريد.');
      });
  }, [token]);

  return (
    <div className="min-h-screen flex items-center justify-center p-8 bg-gradient-to-br from-blue-50 to-green-50 dark:from-gray-900 dark:to-gray-950">
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <div className="flex justify-center mb-4"><div className="p-3 rounded-2xl bg-primary"><Stethoscope className="h-10 w-10 text-white" /></div></div>
          <h1 className="text-2xl font-bold">تأكيد البريد الإلكتروني</h1>
        </div>
        <div className="bg-background rounded-2xl shadow-lg p-8 text-center space-y-4">
          {state === 'loading' && <p className="text-muted-foreground">جارٍ التأكيد...</p>}
          {state === 'ok' && <CheckCircle className="h-16 w-16 text-green-500 mx-auto" />}
          {state === 'error' && <AlertCircle className="h-16 w-16 text-red-500 mx-auto" />}
          {state !== 'loading' && <p className="text-muted-foreground">{message}</p>}
          <Link href="/login"><Button variant="outline" className="mt-2">الذهاب لتسجيل الدخول</Button></Link>
        </div>
      </div>
    </div>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={<div className="min-h-screen flex items-center justify-center">جارٍ التحميل...</div>}>
      <VerifyEmailInner />
    </Suspense>
  );
}
