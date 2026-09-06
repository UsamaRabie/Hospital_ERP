'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Stethoscope, Mail, CheckCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);

  const handleSubmit = (e: React.FormEvent) => { e.preventDefault(); setSent(true); };

  return (
    <div className="min-h-screen flex items-center justify-center p-8 bg-gradient-to-br from-blue-50 to-green-50 dark:from-gray-900 dark:to-gray-950">
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <div className="flex justify-center mb-4"><div className="p-3 rounded-2xl bg-primary"><Stethoscope className="h-10 w-10 text-white" /></div></div>
          <h1 className="text-2xl font-bold">استعادة كلمة المرور</h1>
        </div>
        <div className="bg-background rounded-2xl shadow-lg p-8">
          {sent ? (
            <div className="text-center space-y-4">
              <CheckCircle className="h-16 w-16 text-green-500 mx-auto" />
              <h2 className="text-xl font-semibold">تم إرسال رابط الاستعادة</h2>
              <p className="text-muted-foreground">تم إرسال رابط استعادة كلمة المرور إلى {email}</p>
              <Link href="/login"><Button variant="outline" className="mt-4">العودة لتسجيل الدخول</Button></Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-6">
              <p className="text-muted-foreground text-sm">أدخل بريدك الإلكتروني وسنرسل لك رابطاً لاستعادة كلمة المرور</p>
              <Input label="البريد الإلكتروني" type="email" placeholder="example@email.com" value={email} onChange={(e) => setEmail(e.target.value)} />
              <Button type="submit" className="w-full"><Mail className="h-4 w-4 ml-2" /> إرسال رابط الاستعادة</Button>
              <div className="text-center"><Link href="/login" className="text-sm text-primary hover:underline">العودة لتسجيل الدخول</Link></div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
