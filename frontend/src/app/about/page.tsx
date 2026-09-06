'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Target, Eye, Shield, Heart, Users, Globe, Linkedin, Github, Mail, MessageCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Footer } from '@/components/shared/Footer';
import { DashboardLayout } from '@/components/shared/DashboardLayout';
import { useAppSelector } from '@/hooks/redux';
import { useState, useEffect } from 'react';

function AboutContent() {
  return (
    <>
      <section className="bg-primary text-white py-20 md:py-28">
        <div className="max-w-4xl mx-auto px-4 text-center">
          <h1 className="text-4xl md:text-5xl font-bold mb-4">عن Doctors Zone</h1>
          <p className="text-white/70 text-lg md:text-xl mb-8">منصتك المتكاملة لحجز المواعيد الطبية أونلاين في مصر</p>
          <Link href="/register" className="inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg text-base font-medium transition-all duration-200 h-11 px-8 bg-white text-primary hover:bg-white/90 shadow-sm">
            إنشاء حساب جديد
          </Link>
        </div>
      </section>

      <section className="max-w-5xl mx-auto px-4 py-16 md:py-24">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-12 mb-16">
          <div>
            <h2 className="text-2xl md:text-3xl font-bold mb-4">من نحن؟</h2>
            <p className="text-muted-foreground leading-relaxed mb-4">
              Doctors Zone هي منصة مصرية متكاملة تهدف إلى تسهيل عملية حجز المواعيد الطبية للمرضى،
              وربطهم بأفضل الأطباء في جميع التخصصات.
            </p>
            <p className="text-muted-foreground leading-relaxed">
              نؤمن بأن الرعاية الصحية الجيدة تبدأ بسهولة الوصول إلى الطبيب المناسب،
              لذلك صممنا منصتنا لتكون سهلة الاستخدام، آمنة، وموثوقة.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-4">
            {[
              { icon: <Target className="h-6 w-6" />, title: 'الرسالة', desc: 'تسهيل الوصول للرعاية الصحية' },
              { icon: <Eye className="h-6 w-6" />, title: 'الرؤية', desc: 'الريادة في الحجوزات الطبية أونلاين' },
              { icon: <Shield className="h-6 w-6" />, title: 'الجودة', desc: 'أعلى معايير الخدمة والخصوصية' },
              { icon: <Heart className="h-6 w-6" />, title: 'الإنسانية', desc: 'الرعاية الصحية للجميع' },
            ].map((item) => (
              <div key={item.title} className="p-4 md:p-6 rounded-2xl border bg-card">
                <div className="h-10 w-10 rounded-lg bg-primary/10 text-primary flex items-center justify-center mb-3">{item.icon}</div>
                <h3 className="font-semibold mb-1">{item.title}</h3>
                <p className="text-xs text-muted-foreground">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="py-12 border-t">
          <h2 className="text-2xl md:text-3xl font-bold text-center mb-12">مميزات المنصة</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {[
              { title: 'بحث متقدم', desc: 'فلترة حسب التخصص، المنطقة، سعر الكشف، والتقييم' },
              { title: 'ملف طبي موحد', desc: 'جميع مواعيدك وتقاريرك في مكان واحد' },
              { title: 'تذكيرات مواعيد', desc: 'إشعارات قبل الموعد لتذكيرك' },
              { title: 'تقييم الأطباء', desc: 'تقييمات حقيقية من مرضى سابقين' },
              { title: 'تواصل سريع', desc: 'رسائل مباشرة مع طبيبك' },
              { title: 'إلغاء وإعادة جدولة', desc: 'مرونة في إدارة مواعيدك' },
            ].map((item) => (
              <div key={item.title} className="p-5 rounded-xl border bg-card hover:border-primary/50 transition-colors">
                <h3 className="font-semibold mb-1">{item.title}</h3>
                <p className="text-sm text-muted-foreground">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="py-16 border-t">
          <h2 className="text-2xl md:text-3xl font-bold text-center mb-4">لماذا تسجل كطبيب في Doctors Zone؟</h2>
          <p className="text-muted-foreground text-center max-w-2xl mx-auto mb-10">
            انضم إلى منصتنا لتوسيع قاعدة مرضاك وتقديم خدماتك بشكل أسهل وأكثر احترافية
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 mb-10">
            {[
              { title: 'وصول لآلاف المرضى', desc: 'مرضى يبحثون عن طبيب مثلك في جميع التخصصات والمحافظات' },
              { title: 'جدولة ذكية', desc: 'نظام حجز متطور يدير مواعيدك وينظم وقتك بكفاءة' },
              { title: 'ملف تعريفي احترافي', desc: 'صفحة خاصة بك تعرض مؤهلاتك وخبراتك وتقييمات المرضى' },
              { title: 'تواصل مباشر', desc: 'نظام رسائل مدمج للتواصل السريع مع مرضاك' },
              { title: 'تقييمات وسمعة', desc: 'بني سمعتك من خلال تقييمات حقيقية من المرضى' },
              { title: 'تقارير وإحصائيات', desc: 'تابع أداءك وعدد حجوزاتك وإيراداتك في لوحة تحكم خاصة' },
            ].map((item) => (
              <div key={item.title} className="p-5 rounded-xl border bg-card hover:border-primary/50 transition-colors">
                <h3 className="font-semibold mb-1">{item.title}</h3>
                <p className="text-sm text-muted-foreground">{item.desc}</p>
              </div>
            ))}
          </div>
          <div className="text-center">
            <Link href="/register" className="inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg text-base font-medium transition-all duration-200 h-11 px-8 bg-primary text-primary-foreground hover:bg-primary/90 shadow-sm">
              إنشاء حساب كطبيب الآن
            </Link>
          </div>
        </div>

        <div className="py-12 border-t text-center">
          <h2 className="text-2xl font-bold mb-6">تواصل مع المطور</h2>
          <p className="text-muted-foreground mb-8">تم تطوير هذه المنصة بواسطة</p>
          <div className="flex flex-col items-center gap-4">
            <div className="h-20 w-20 rounded-full bg-primary flex items-center justify-center text-white text-3xl font-bold">U</div>
            <h3 className="text-xl font-bold">أسامة ربيع</h3>
            <p className="text-muted-foreground">مطور Full Stack</p>
            <div className="flex items-center gap-4">
              <a href="https://portfolio-usamarabie.netlify.app/" target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 px-4 py-2 rounded-lg border hover:bg-muted transition-colors text-sm">
                <Globe className="h-4 w-4" /> Portfolio
              </a>
              <a href="https://www.linkedin.com/in/usama-rabie-9881b1201/" target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 px-4 py-2 rounded-lg border hover:bg-muted transition-colors text-sm">
                <Linkedin className="h-4 w-4" /> LinkedIn
              </a>
              <a href="https://github.com/UsamaRabie" target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 px-4 py-2 rounded-lg border hover:bg-muted transition-colors text-sm">
                <Github className="h-4 w-4" /> GitHub
              </a>
            </div>
            <a href="https://wa.me/201099763724" target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 px-4 py-2 rounded-lg border hover:bg-muted transition-colors text-sm">
              <MessageCircle className="h-4 w-4 text-green-500" /> 01099763724
            </a>
            <a href="mailto:usamarabie21@gmail.com" className="flex items-center gap-2 text-muted-foreground hover:text-foreground transition-colors text-sm">
              <Mail className="h-4 w-4" /> usamarabie21@gmail.com
            </a>
          </div>
        </div>
      </section>
    </>
  );
}

export default function AboutPage() {
  const router = useRouter();
  const { token } = useAppSelector((state) => state.auth);
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); }, []);

  if (mounted && token) {
    return (
      <DashboardLayout>
        <AboutContent />
      </DashboardLayout>
    );
  }

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-50 w-full border-b bg-background/95 backdrop-blur">
        <div className="max-w-7xl mx-auto flex h-16 items-center justify-between px-4 md:px-6">
          <Link href="/" className="flex items-center gap-2">
            <span className="text-3xl">🩺</span>
            <span className="text-xl font-bold text-primary">Doctors Zone</span>
          </Link>
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
            <Link href="/" className="text-muted-foreground hover:text-primary transition-colors">الرئيسية</Link>
            <Link href="/about" className="text-foreground hover:text-primary transition-colors">عن المنصة</Link>
            <Link href="/doctors" className="text-muted-foreground hover:text-primary transition-colors">الأطباء</Link>
          </nav>
          <div className="flex items-center gap-3">
            <Button variant="ghost" onClick={() => router.push('/login')}>تسجيل دخول</Button>
            <Button onClick={() => router.push('/register')}>إنشاء حساب</Button>
          </div>
        </div>
      </header>

      <AboutContent />

      <Footer />
    </div>
  );
}
