import Link from 'next/link';
import { HOSPITAL_NAME } from '@/lib/branding';
import { Globe, Linkedin, Github, Mail, Heart, MessageCircle } from 'lucide-react';

export function Footer() {
  return (
    <footer className="border-t bg-background">
      <div className="max-w-7xl mx-auto px-4 py-12 md:py-16">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
          <div>
            <div className="flex items-center gap-2 mb-4">
              <span className="text-3xl">🩺</span>
              <span className="text-xl font-bold text-primary">{HOSPITAL_NAME}</span>
            </div>
            <p className="text-muted-foreground text-sm leading-relaxed">
              {HOSPITAL_NAME}: نظام متكامل لإدارة المستشفى: المواعيد والزيارات والفواتير والصيدلية والمخزون والموارد البشرية والحسابات.
            </p>
          </div>

          <div>
            <h3 className="font-semibold mb-4">روابط سريعة</h3>
            <ul className="space-y-2 text-sm">
              <li><Link href="/" className="text-muted-foreground hover:text-foreground transition-colors">الرئيسية</Link></li>
              <li><Link href="/about" className="text-muted-foreground hover:text-foreground transition-colors">عن المنصة</Link></li>
              <li><Link href="/doctors" className="text-muted-foreground hover:text-foreground transition-colors">الأطباء</Link></li>
              <li><Link href="/login" className="text-muted-foreground hover:text-foreground transition-colors">تسجيل دخول</Link></li>
              <li><Link href="/register" className="text-muted-foreground hover:text-foreground transition-colors">إنشاء حساب</Link></li>
            </ul>
          </div>

          <div>
            <h3 className="font-semibold mb-4">تواصل مع المطور</h3>
            <ul className="space-y-3 text-sm">
              <li>
                <a href="https://portfolio-usamarabie.netlify.app/" target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 text-muted-foreground hover:text-foreground transition-colors">
                  <Globe className="h-4 w-4" /> Portfolio
                </a>
              </li>
              <li>
                <a href="https://www.linkedin.com/in/usama-rabie-9881b1201/" target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 text-muted-foreground hover:text-foreground transition-colors">
                  <Linkedin className="h-4 w-4" /> LinkedIn
                </a>
              </li>
              <li>
                <a href="https://github.com/UsamaRabie" target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 text-muted-foreground hover:text-foreground transition-colors">
                  <Github className="h-4 w-4" /> GitHub
                </a>
              </li>
              <li>
                <a href="https://wa.me/201099763724" target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 text-muted-foreground hover:text-foreground transition-colors">
                  <MessageCircle className="h-4 w-4 text-green-500" /> 01099763724
                </a>
              </li>
              <li>
                <a href="mailto:usamarabie21@gmail.com" className="flex items-center gap-2 text-muted-foreground hover:text-foreground transition-colors">
                  <Mail className="h-4 w-4" /> usamarabie21@gmail.com
                </a>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-10 pt-6 border-t text-center text-sm text-muted-foreground">
          <p className="flex items-center justify-center gap-1">
            © {new Date().getFullYear()} {HOSPITAL_NAME}. جميع الحقوق محفوظة. صمم وطور بواسطة
            <a href="https://portfolio-usamarabie.netlify.app/" target="_blank" rel="noopener noreferrer" className="font-medium text-primary hover:underline inline-flex items-center gap-1">
              <Heart className="h-3.5 w-3.5 fill-red-500 text-red-500" /> أسامة ربيع
            </a>
          </p>
        </div>
      </div>
    </footer>
  );
}
