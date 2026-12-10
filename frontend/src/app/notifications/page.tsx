'use client';
import { DATE_LOCALE } from '@/lib/format';

import { useEffect } from 'react';
import { Bell } from 'lucide-react';
import { DashboardLayout } from '@/components/shared/DashboardLayout';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { useAppDispatch, useAppSelector } from '@/hooks/redux';
import { fetchNotifications, markAsRead, markAllAsRead } from '@/store/slices/notificationSlice';
import { INotification } from '@/types';

export default function NotificationsPage() {
  const dispatch = useAppDispatch();
  const { notifications, unreadCount, loading } = useAppSelector((state) => state.notifications);

  useEffect(() => {
    dispatch(fetchNotifications() as any);
  }, [dispatch]);

  const openRelated = (n: INotification) => {
    if (!n.isRead) dispatch(markAsRead(n._id) as any);
  };

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-bold">الإشعارات</h1>
            <p className="text-muted-foreground mt-1">كل الأحداث الحديثة في حسابك</p>
          </div>
          {unreadCount > 0 && (
            <Button variant="outline" onClick={() => dispatch(markAllAsRead() as any)}>
              تعيين الكل كمقروء
            </Button>
          )}
        </div>

        {loading ? (
          <div className="space-y-4">
            {[1, 2, 3].map((i) => <Skeleton key={i} className="h-20 w-full rounded-xl" />)}
          </div>
        ) : notifications.length === 0 ? (
          <Card>
            <div className="p-12 text-center">
              <Bell className="h-12 w-12 mx-auto mb-3 text-muted-foreground/50" />
              <p className="text-muted-foreground">لا توجد إشعارات حالياً</p>
            </div>
          </Card>
        ) : (
          <div className="space-y-3">
            {notifications.map((n) => (
              <button
                key={n._id}
                onClick={() => openRelated(n)}
                className={`w-full text-right rounded-xl border bg-background p-4 transition-colors hover:bg-accent/40 ${n.isRead ? 'opacity-70' : ''}`}
              >
                <div className="flex items-start gap-3">
                  <div className="flex-1">
                    <p className="font-medium">{n.title}</p>
                    <p className="text-sm text-muted-foreground mt-1">{n.message}</p>
                    {n.createdAt && (
                      <p className="text-xs text-muted-foreground/70 mt-2">
                        {new Date(n.createdAt).toLocaleString(DATE_LOCALE)}
                      </p>
                    )}
                  </div>
                  {!n.isRead && <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-primary" />}
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}