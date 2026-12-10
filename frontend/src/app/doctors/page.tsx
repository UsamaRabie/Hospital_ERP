'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { Search, MapPin, Star, Filter, SlidersHorizontal, ChevronLeft, ChevronRight } from 'lucide-react';
import { DashboardLayout } from '@/components/shared/DashboardLayout';
import { Card, CardContent } from '@/components/ui/card';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { doctorApi } from '@/lib/api';
import { specialties, formatPrice } from '@/lib/utils';
import { IDoctor } from '@/types';

export default function DoctorsPage() {
  const [doctors, setDoctors] = useState<IDoctor[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [specialty, setSpecialty] = useState('');
  const [location, setLocation] = useState('');
  const [gender, setGender] = useState('');
  const [sort, setSort] = useState('-rating');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [showFilters, setShowFilters] = useState(false);

  useEffect(() => { loadDoctors(); }, [page, sort, specialty, location, gender]);

  useEffect(() => {
    if (!search.trim()) { setPage(1); loadDoctors(); return; }
    const timer = setTimeout(() => { setPage(1); loadDoctors(); }, 400);
    return () => clearTimeout(timer);
  }, [search]);

  const loadDoctors = async () => {
    setLoading(true);
    try {
      const params: Record<string, string | number> = { page, limit: 12, sort };
      if (specialty) params.specialty = specialty;
      if (location) params.location = location;
      if (gender) params.gender = gender;
      if (search) params.search = search;
      const res = await doctorApi.getAll(params);
      setDoctors(res.data.doctors);
      setTotalPages(res.data.pagination.pages);
    } catch (error) { console.error(error); }
    finally { setLoading(false); }
  };

  return (
    <DashboardLayout allowedRoles={['patient']}>
      <div className="space-y-6">
        <div><h1 className="text-3xl font-bold">البحث عن أطباء</h1><p className="text-muted-foreground mt-1">ابحث عن الطبيب المناسب لك</p></div>
        <div className="flex flex-col md:flex-row gap-3">
          <div className="flex-1 relative">
            <Search className="absolute right-3 top-1/2 -translate-y-1/2 h-5 w-5 text-muted-foreground" />
            <Input placeholder="ابحث عن طبيب، تخصص، أو منطقة..." className="pr-10" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <Button onClick={() => { setPage(1); loadDoctors(); }}>بحث</Button>
          <Button variant="outline" onClick={() => setShowFilters(!showFilters)}><SlidersHorizontal className="h-4 w-4 ml-2" /> تصفية</Button>
        </div>
        {showFilters && (
          <Card className="animate-slide-in">
            <CardContent className="p-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <Select label="التخصص" options={specialties} placeholder="كل التخصصات" value={specialty} onChange={(e) => setSpecialty(e.target.value)} />
                <Input label="الموقع" placeholder="المدينة أو المنطقة" value={location} onChange={(e) => setLocation(e.target.value)} />
                <Select label="جنس الطبيب" options={[{ value: '', label: 'الكل' }, { value: 'male', label: 'ذكر' }, { value: 'female', label: 'أنثى' }]} value={gender} onChange={(e) => setGender(e.target.value)} />
                <Select label="ترتيب حسب" options={[{ value: '-rating', label: 'التقييم' }, { value: '-experience', label: 'سنوات الخبرة' }]} value={sort} onChange={(e) => setSort(e.target.value)} />
              </div>
            </CardContent>
          </Card>
        )}
        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <Card key={i}><CardContent className="p-6">
                <div className="flex items-center gap-4 mb-4"><Skeleton className="h-16 w-16 rounded-full" /><div className="space-y-2 flex-1"><Skeleton className="h-4 w-3/4" /><Skeleton className="h-3 w-1/2" /></div></div>
                <div className="space-y-2"><Skeleton className="h-3 w-full" /><Skeleton className="h-3 w-2/3" /><Skeleton className="h-3 w-1/2" /></div>
              </CardContent></Card>
            ))}
          </div>
        ) : doctors.length === 0 ? (
          <div className="text-center py-16"><Search className="h-16 w-16 mx-auto mb-4 text-muted-foreground/50" /><h3 className="text-xl font-semibold mb-2">لا توجد نتائج</h3><p className="text-muted-foreground">حاول تغيير معايير البحث</p></div>
        ) : (
          <>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {doctors.map((doctor) => {
                const user = doctor.user as any;
                return (
                  <Link key={doctor._id} href={`/doctors/${doctor._id}`}>
                    <Card className="card-hover cursor-pointer h-full"><CardContent className="p-6">
                        <div className="flex items-center gap-4 mb-4">
                        <Avatar src={user?.avatar} alt={user?.name || 'طبيب'} fallback={(user?.name || 'ط')[0]} size="lg" />
                        <div className="flex-1 min-w-0"><h3 className="font-semibold text-lg truncate">د. {user?.name}</h3><p className="text-sm text-primary">{doctor.specialty}</p><p className="text-xs text-muted-foreground">{doctor.gender === 'male' ? 'ذكر' : 'أنثى'}</p></div>
                      </div>
                      <div className="space-y-2 text-sm">
                        <div className="flex items-center gap-2 text-muted-foreground"><MapPin className="h-4 w-4" /><span className="truncate">{doctor.clinicLocation}</span></div>
                        <div className="flex items-center gap-2"><Star className="h-4 w-4 text-yellow-500 fill-yellow-500" /><span className="font-medium">{doctor.rating.toFixed(1)}</span><span className="text-muted-foreground">({doctor.totalReviews} تقييم)</span></div>
                        <div className="flex items-center gap-4"><span className="text-muted-foreground">{doctor.experience} سنة خبرة</span></div>
                      </div>
                      <div className="mt-4"><Badge variant="secondary" className="w-full justify-center py-1.5">عرض الملف الشخصي</Badge></div>
                    </CardContent></Card>
                  </Link>
                );
              })}
            </div>
            {totalPages > 1 && (
              <div className="flex items-center justify-center gap-2 mt-8">
                <Button variant="outline" size="sm" onClick={() => setPage(Math.max(1, page - 1))} disabled={page === 1}><ChevronRight className="h-4 w-4" /></Button>
                {Array.from({ length: totalPages }, (_, i) => i + 1).map((p) => (<Button key={p} variant={p === page ? 'default' : 'outline'} size="sm" onClick={() => setPage(p)}>{p}</Button>))}
                <Button variant="outline" size="sm" onClick={() => setPage(Math.min(totalPages, page + 1))} disabled={page === totalPages}><ChevronLeft className="h-4 w-4" /></Button>
              </div>
            )}
          </>
        )}
      </div>
    </DashboardLayout>
  );
}
