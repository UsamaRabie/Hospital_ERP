'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Eye, EyeOff, Stethoscope } from 'lucide-react';
import { loginSchema, LoginFormData } from '@/lib/validations';
import { useAppDispatch, useAppSelector } from '@/hooks/redux';
import { login, googleAuth } from '@/store/slices/authSlice';
import { authApi } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import toast from 'react-hot-toast';
import { useHospitalNames } from '@/lib/useHospitalName';

declare global {
  interface Window { google?: any; }
}

function getHomeRedirect(role?: string): string {
  switch (role) {
    case 'hospital_admin':
      return '/admin/dashboard';
    case 'accountant':
      return '/accountant/dashboard';
    case 'receptionist':
    case 'nurse':
      return '/reception/dashboard';
    case 'doctor':
      return '/doctor/dashboard';
    default:
      return '/dashboard';
  }
}

export default function LoginPage() {
  const { ar: hospitalName } = useHospitalNames();
  const [showPassword, setShowPassword] = useState(false);
  const router = useRouter();
  const dispatch = useAppDispatch();
  const { token, loading } = useAppSelector((state) => state.auth);

  const { register: reg, handleSubmit, formState: { errors } } = useForm<LoginFormData>({
    resolver: zodResolver(loginSchema),
  });

  useEffect(() => {
    if (token) {
      const user = JSON.parse(localStorage.getItem('user') || '{}');
      router.push(getHomeRedirect(user.role));
    }
  }, [token, router]);

  useEffect(() => {
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.onload = () => {
      if (window.google) {
        window.google.accounts.id.initialize({
          client_id: process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || 'your-google-client-id',
          callback: handleGoogleResponse,
        });
        window.google.accounts.id.renderButton(
          document.getElementById('google-signin-button'),
          { theme: 'outline', size: 'large', width: '100%', text: 'signin_with', locale: 'ar' }
        );
      }
    };
    document.body.appendChild(script);
  }, []);

  const handleGoogleResponse = async (response: any) => {
    try {
      const result = await dispatch(googleAuth({ credential: response.credential })).unwrap();
      toast.success('تم تسجيل الدخول بنجاح');
      router.push(getHomeRedirect(result.user?.role));
    } catch (error: any) { toast.error(error || 'فشل تسجيل الدخول عبر Google'); }
  };

  const [needsVerification, setNeedsVerification] = useState('');

  const onSubmit = async (data: LoginFormData) => {
    try {
      const result = await dispatch(login(data)).unwrap();
      toast.success('تم تسجيل الدخول بنجاح');
      router.push(getHomeRedirect(result.user?.role));
    } catch (error: any) {
      if (error?.code === 'EMAIL_NOT_VERIFIED') {
        setNeedsVerification(error.email || data.email);
        toast.error(error.message);
        return;
      }
      toast.error(typeof error === 'string' ? error : error?.message || 'فشل تسجيل الدخول');
    }
  };

  const resendVerification = async () => {
    try {
      await authApi.resendVerification({ email: needsVerification });
      toast.success('لو الحساب موجود وغير مؤكد، وصلك رابط جديد.');
    } catch {
      toast.error('تعذر إرسال الرسالة، حاول لاحقاً');
    }
  };

  return (
    <div className="min-h-screen flex">
      <div className="flex-1 flex items-center justify-center p-8">
        <div className="w-full max-w-md space-y-8">
          <div className="text-center">
            <div className="flex justify-center mb-4">
              <div className="p-3 rounded-2xl bg-primary"><Stethoscope className="h-10 w-10 text-white" /></div>
            </div>
            <h1 className="text-3xl font-bold">تسجيل الدخول</h1>
            <p className="text-muted-foreground mt-2">مرحباً بعودتك! يرجى تسجيل الدخول إلى حسابك</p>
          </div>
          <div id="google-signin-button" className="flex justify-center" />
          <div className="relative">
            <div className="absolute inset-0 flex items-center"><span className="w-full border-t border-border/60" /></div>
            <div className="relative flex justify-center text-xs uppercase"><span className="bg-background px-2 text-muted-foreground">أو</span></div>
          </div>
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            <Input label="البريد الإلكتروني" type="email" placeholder="example@email.com" {...reg('email')} error={errors.email?.message} />
            <div className="relative">
              <Input label="كلمة المرور" type={showPassword ? 'text' : 'password'} placeholder="••••••••" {...reg('password')} error={errors.password?.message} />
              <button type="button" onClick={() => setShowPassword(!showPassword)} className="absolute left-3 top-[38px] text-muted-foreground">
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            <div className="flex items-center justify-end">
              <Link href="/forgot-password" className="text-sm text-primary hover:underline">نسيت كلمة المرور؟</Link>
            </div>
            {needsVerification && (
              <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
                بريدك لم يُؤكَّد بعد.
                <button type="button" onClick={resendVerification} className="mr-2 font-medium text-primary underline">
                  إعادة إرسال رابط التأكيد
                </button>
              </div>
            )}
            <Button type="submit" className="w-full h-11" size="lg" loading={loading}>تسجيل الدخول</Button>
          </form>
          <p className="text-center text-sm text-muted-foreground">ليس لديك حساب؟ <Link href="/register" className="text-primary font-medium hover:underline">إنشاء حساب جديد</Link></p>
        </div>
      </div>
      <div className="hidden lg:flex flex-1 bg-navy items-center justify-center p-8 relative overflow-hidden">
        <div className="absolute inset-0 opacity-5">
          <div className="absolute top-10 left-10 text-8xl">🩺</div>
          <div className="absolute bottom-10 right-10 text-8xl">🏥</div>
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 text-8xl">❤️</div>
        </div>
        <div className="text-center text-white relative z-10">
          <h2 className="text-4xl font-bold mb-4">{hospitalName}</h2>
          <p className="text-xl text-white/70">نظام إدارة المستشفى المتكامل</p>
          <p className="text-white/50 mt-2 max-w-md">المواعيد، الملفات الطبية، الفواتير، والخزينة — في مكان واحد</p>
        </div>
      </div>
    </div>
  );
}
