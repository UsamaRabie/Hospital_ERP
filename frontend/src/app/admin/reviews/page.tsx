'use client';

import { useState, useEffect } from 'react';
import { Star, Trash2 } from 'lucide-react';
import { DashboardLayout } from '@/components/shared/DashboardLayout';
import { Card, CardContent } from '@/components/ui/card';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { reviewApi, adminApi } from '@/lib/api';
import { IReview } from '@/types';
import toast from 'react-hot-toast';

export default function AdminReviewsPage() {
  const [reviews, setReviews] = useState<IReview[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => { adminApi.getAllReviews({ limit: '100' }).then((res) => setReviews(res.data.reviews || [])).catch(console.error).finally(() => setLoading(false)); }, []);

  const deleteReview = async (id: string) => {
    try { await reviewApi.delete(id); toast.success('تم حذف التقييم'); setReviews((prev) => prev.filter((r) => r._id !== id)); }
    catch (error) { console.error(error); }
  };

  return (
    <DashboardLayout allowedRoles={['hospital_admin']}>
      <div className="space-y-6">
        <div><h1 className="text-3xl font-bold">إدارة التقييمات</h1><p className="text-muted-foreground mt-1">مراجعة وإدارة تقييمات المرضى</p></div>
        {loading ? (
          <div className="space-y-4">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-24 w-full rounded-xl" />)}</div>
        ) : (
          <div className="space-y-3">
            {reviews.map((review) => {
              const patient = review.patient as any;
              const doctor = review.doctor as any;
              return (
                <Card key={review._id}><CardContent className="p-4">
                  <div className="flex items-start gap-4">
                    <Avatar src={patient?.user?.avatar} alt={patient?.user?.name} fallback={(patient?.user?.name || 'م')[0]} />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between">
                        <div><p className="font-semibold">{patient?.user?.name || 'مريض'}</p><p className="text-xs text-muted-foreground">د. {doctor?.user?.name || 'طبيب'}</p></div>
                        <div className="flex items-center gap-2">
                          <div className="flex">{[1, 2, 3, 4, 5].map((star) => (<Star key={star} className={`h-4 w-4 ${star <= review.rating ? 'text-yellow-500 fill-yellow-500' : 'text-gray-300'}`} />))}</div>
                          <Button size="sm" variant="destructive" onClick={() => deleteReview(review._id)}><Trash2 className="h-4 w-4" /></Button>
                        </div>
                      </div>
                      <p className="text-sm mt-2 text-muted-foreground">{review.comment}</p>
                      {review.doctorResponse && <div className="mt-2 p-2 rounded-lg bg-muted text-sm border-r-4 border-primary"><span className="font-medium text-primary">رد الطبيب: </span>{review.doctorResponse}</div>}
                    </div>
                  </div>
                </CardContent></Card>
              );
            })}
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
