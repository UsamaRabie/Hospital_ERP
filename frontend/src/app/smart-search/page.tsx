'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Search, MapPin, Star, Sparkles, Stethoscope } from 'lucide-react';
import { DashboardLayout } from '@/components/shared/DashboardLayout';
import { Card, CardContent } from '@/components/ui/card';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { doctorApi } from '@/lib/api';
import { formatPrice } from '@/lib/utils';
import { IDoctor } from '@/types';

export const dynamic = 'force-dynamic';

export default function SmartSearchPage() {
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [result, setResult] = useState<{
    doctors: IDoctor[];
    suggestions: { specialty: string; score: number }[];
    detectedSpecialty?: string | null;
    confidence?: 'high' | 'medium' | 'low';
    message?: string;
    disclaimer?: string;
  } | null>(null);

  const handleSearch = async () => {
    if (!query.trim()) return;
    setLoading(true);
    setSearched(true);
    try {
      const res = await doctorApi.smartSearch(query);
      setResult(res.data);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  return (
    <DashboardLayout allowedRoles={['patient']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-3xl font-bold flex items-center gap-3">
            <Sparkles className="h-8 w-8 text-primary" />
            البحث الذكي
          </h1>
          <p className="text-muted-foreground mt-1">صف الأعراض اللي بتعاني منها واحنا هنقولك تروح لتخصص إيه</p>
        </div>

        <Card className="bg-primary border-0">
          <CardContent className="p-6">
            <div className="flex flex-col md:flex-row gap-3">
              <div className="flex-1 relative">
                <Stethoscope className="absolute right-3 top-1/2 -translate-y-1/2 h-5 w-5 text-white/60" />
                <Input
                  placeholder="اكتب الأعراض اللي بتعاني منها... مثال: 'ألم في الصدر وضيق تنفس'"
                  className="pr-10 border-0 bg-white/20 text-white placeholder:text-white/60 text-base"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
                />
              </div>
              <Button onClick={handleSearch} disabled={!query.trim() || loading} loading={loading} className="bg-white text-primary hover:bg-white/90">
                <Search className="h-4 w-4 ml-2" />تحليل الأعراض
              </Button>
            </div>
            <p className="text-white/70 text-sm mt-3">مثال: صداع نصفي مع غثيان وحساسية للضوء • ألم في الركبة مع تورم • حكة وطفح جلدي</p>
          </CardContent>
        </Card>

        {loading && (
          <div className="space-y-3">
            <Skeleton className="h-8 w-2/3" />
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {[1, 2, 3].map((i) => <Skeleton key={i} className="h-48 rounded-2xl" />)}
            </div>
          </div>
        )}

        {!loading && searched && result && (
          <div className="space-y-6">
            {result.detectedSpecialty && (
              <Card className="border-primary/30 bg-primary/5">
                <CardContent className="p-4 flex items-center gap-3">
                  <Sparkles className="h-6 w-6 text-primary" />
                  <div>
                    <p className="font-semibold text-lg">التخصص المقترح: {result.detectedSpecialty}</p>
                    {result.message && <p className="text-sm text-muted-foreground">{result.message}</p>}
                  </div>
                </CardContent>
              </Card>
            )}

            {result.doctors && result.doctors.length > 0 ? (
              <>
                <h2 className="text-xl font-semibold">أطباء {result.detectedSpecialty}:</h2>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {result.doctors.map((doctor) => {
                    const user = doctor.user as any;
                    return (
                      <Link key={doctor._id} href={`/doctors/${doctor._id}`}>
                        <Card className="card-hover cursor-pointer h-full"><CardContent className="p-6">
                          <div className="flex items-center gap-4 mb-4">
                            <Avatar src={user?.avatar} alt={user?.name || 'طبيب'} fallback={(user?.name || 'ط')[0]} size="lg" />
                            <div className="flex-1 min-w-0"><h3 className="font-semibold text-lg truncate">د. {user?.name}</h3><p className="text-sm text-primary">{doctor.specialty}</p></div>
                          </div>
                          <div className="space-y-2 text-sm">
                            <div className="flex items-center gap-2 text-muted-foreground"><MapPin className="h-4 w-4" /><span className="truncate">{doctor.clinicLocation}</span></div>
                            <div className="flex items-center gap-2"><Star className="h-4 w-4 text-yellow-500 fill-yellow-500" /><span className="font-medium">{doctor.rating.toFixed(1)}</span><span className="text-muted-foreground">({doctor.totalReviews} تقييم)</span></div>
                            <div className="flex items-center gap-4"><span className="text-muted-foreground">{doctor.experience} سنة خبرة</span><span className="text-primary font-semibold">{formatPrice(doctor.consultationFee)}</span></div>
                          </div>
                          <div className="mt-4"><Badge variant="secondary" className="w-full justify-center py-1.5">عرض الملف الشخصي</Badge></div>
                        </CardContent></Card>
                      </Link>
                    );
                  })}
                </div>
              </>
            ) : searched && !loading ? (
              <div className="text-center py-12">
                <Stethoscope className="h-16 w-16 mx-auto mb-4 text-muted-foreground/50" />
                <h3 className="text-xl font-semibold mb-2">لم نتمكن من تحديد التخصص</h3>
                <p className="text-muted-foreground mb-4">حاول كتابة أعراض أكثر تفصيلاً، مثال: "ألم في البطن مع غثيان وقيء"</p>
                <p className="text-sm text-muted-foreground/70">يمكنك أيضاً استخدام البحث العادي من صفحة الأطباء</p>
              </div>
            ) : null}

            {result.disclaimer && (
              <div className="text-center py-3 px-4 rounded-lg bg-yellow-50 dark:bg-yellow-950/30 border border-yellow-200 dark:border-yellow-800">
                <p className="text-xs text-yellow-700 dark:text-yellow-300">{result.disclaimer}</p>
              </div>
            )}
          </div>
        )}

        {!loading && !searched && (
          <div className="text-center py-16">
            <Sparkles className="h-20 w-20 mx-auto mb-6 text-primary/30" />
            <h2 className="text-2xl font-bold mb-2">كيف يعمل البحث الذكي؟</h2>
            <div className="max-w-2xl mx-auto grid grid-cols-1 md:grid-cols-3 gap-6 mt-8 text-right">
              {[
                { step: '1', title: 'اكتب الأعراض', desc: 'صف الأعراض اللي بتعاني منها بأي كلمات' },
                { step: '2', title: 'تحليل ذكي', desc: 'النظام يحلل الأعراض ويحدد التخصص المناسب' },
                { step: '3', title: 'اعرض الأطباء', desc: 'شوف أفضل الأطباء في التخصص المقترح واحجز' },
              ].map((item) => (
                <div key={item.step} className="p-4">
                  <div className="h-10 w-10 rounded-full bg-primary/10 text-primary flex items-center justify-center font-bold mx-auto mb-3">{item.step}</div>
                  <h3 className="font-semibold mb-1">{item.title}</h3>
                  <p className="text-sm text-muted-foreground">{item.desc}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
