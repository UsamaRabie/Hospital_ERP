import type { Metadata } from 'next';
import './globals.css';
import { Providers } from '@/components/shared/Providers';
import { HOSPITAL_NAME } from '@/lib/branding';

export const metadata: Metadata = {
  title: `${HOSPITAL_NAME} | نظام إدارة المستشفى`,
  description: 'نظام إدارة المستشفى: المواعيد، الزيارات، الفواتير، الصيدلية، المخزون، الموارد البشرية والحسابات',
  keywords: 'مستشفى, إدارة, مواعيد, فواتير, صيدلية, مخزون, موارد بشرية, حسابات',
  icons: {
    icon: '/images/logo.svg',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl" suppressHydrationWarning>
      <body className="font-cairo antialiased" dir="rtl">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
