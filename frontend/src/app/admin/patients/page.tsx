'use client';
import { DATE_LOCALE } from '@/lib/format';

import { useState, useEffect } from 'react';
import { Ban, Check } from 'lucide-react';
import { DashboardLayout } from '@/components/shared/DashboardLayout';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Avatar } from '@/components/ui/avatar';
import { Skeleton } from '@/components/ui/skeleton';
import Pagination from '@/components/shared/Pagination';
import { adminApi } from '@/lib/api';
import toast from 'react-hot-toast';

export default function AdminPatientsPage() {
  const [patients, setPatients] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ page: 1, pages: 1, total: 0 });

  const loadPatients = (pageNum = page) => {
    setLoading(true);
    adminApi.getPatients({ page: pageNum, limit: 20 })
      .then((res) => {
        setPatients(res.data.patients || []);
        setPagination(res.data.pagination || { page: 1, pages: 1, total: 0 });
      })
      .catch(console.error)
      .finally(() => setLoading(false));
  };

  useEffect(() => { loadPatients(1); }, []);

  const handlePageChange = (newPage: number) => {
    setPage(newPage);
    loadPatients(newPage);
  };

  const toggleStatus = async (id: string) => {
    try { await adminApi.toggleUserStatus(id); toast.success('تم تحديث حالة المستخدم'); loadPatients(); }
    catch (error) { console.error(error); }
  };

  return (
    <DashboardLayout allowedRoles={['hospital_admin']}>
      <div className="space-y-6">
        <div><h1 className="text-3xl font-bold">إدارة المرضى</h1><p className="text-muted-foreground mt-1">عرض وإدارة حسابات المرضى</p></div>
        {loading ? (
          <div className="space-y-4">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-20 w-full rounded-xl" />)}</div>
        ) : (
          <div className="space-y-3">
            {patients.map((pat: any) => (
              <Card key={pat._id}><CardContent className="p-4 flex items-center gap-4">
                <Avatar src={pat.user?.avatar} alt={pat.user?.name} fallback={(pat.user?.name || 'م')[0]} size="md" />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2"><h3 className="font-semibold">{pat.user?.name}</h3><Badge variant={pat.user?.isActive ? 'success' : 'destructive'}>{pat.user?.isActive ? 'نشط' : 'موقوف'}</Badge></div>
                  <p className="text-sm text-muted-foreground">{pat.user?.email}</p>
                  <p className="text-xs text-muted-foreground">{pat.gender || 'غير محدد'} | {pat.bloodGroup || 'غير محدد'} | {pat.dateOfBirth ? new Date(pat.dateOfBirth).toLocaleDateString(DATE_LOCALE) : 'غير محدد'}</p>
                </div>
                <Button size="sm" variant={pat.user?.isActive ? 'destructive' : 'outline'} onClick={() => toggleStatus(pat.user?._id)}>
                  {pat.user?.isActive ? <Ban className="h-4 w-4 ml-1" /> : <Check className="h-4 w-4 ml-1" />}{pat.user?.isActive ? 'تعطيل' : 'تفعيل'}
                </Button>
              </CardContent></Card>
            ))}
            <Pagination
              page={pagination.page}
              pages={pagination.pages}
              total={pagination.total}
              label="مريض"
              onChange={handlePageChange}
            />
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
