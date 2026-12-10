'use client';

import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Stethoscope, Lock, CheckCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { authApi } from '@/lib/api';

function ResetPasswordForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get('token') || '';
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (password !== confirm) {
      setError('كلمتا المرور غير متطابقتين');
      return;
    }
    setLoading(true);
    try {
      await authApi.resetPassword({ token, password });
      setDone(true);
      setTimeout(() => router.push('/login'), 2000);
    } catch (err: any) {
      setError(err?.response?.data?.message || 'تعذر تعيين كلمة المرور');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-8 bg-gradient-to-br from-blue-50 to-green-50 dark:from-gray-900 dark:to-gray-950">
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <div className="flex justify-center mb-4"><div className="p-3 rounded-2xl bg-primary"><Stethoscope className="h-10 w-10 text-white" /></div></div>
          <h1 className="text-2xl font-bold">تعيين كلمة مرور جديدة</h1>
        </div>
        <div className="bg-background rounded-2xl shadow-lg p-8">
          {done ? (
            <div className="text-center space-y-4">
              <CheckCircle className="h-16 w-16 text-green-500 mx-auto" />
              <h2 className="text-xl font-semibold">تم تعيين كلمة المرور</h2>
              <p className="text-muted-foreground">جارٍ تحويلك إلى صفحة تسجيل الدخول...</p>
              <Link href="/login"><Button variant="outline" className="mt-4">تسجيل الدخول</Button></Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-6">
              <p className="text-muted-foreground text-sm">
                اختر كلمة مرور جديدة لا تقل عن 10 أحرف وتحتوي على حرف ورقم.
              </p>
              {!token && <p className="text-sm text-red-500">الرابط غير صالح. اطلب رابطاً جديداً.</p>}
              <Input label="كلمة المرور الجديدة" type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
              <Input label="تأكيد كلمة المرور" type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
              {error && <p className="text-sm text-red-500">{error}</p>}
              <Button type="submit" className="w-full" disabled={loading || !token}>
                <Lock className="h-4 w-4 ml-2" /> {loading ? 'جارٍ الحفظ...' : 'تعيين كلمة المرور'}
              </Button>
              <div className="text-center"><Link href="/login" className="text-sm text-primary hover:underline">العودة لتسجيل الدخول</Link></div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<div className="min-h-screen flex items-center justify-center">جارٍ التحميل...</div>}>
      <ResetPasswordForm />
    </Suspense>
  );
}
