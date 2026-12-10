'use client';

import { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { HOSPITAL_NAME } from '@/lib/branding';
import { useHospitalNames } from '@/lib/useHospitalName';
import { useRouter } from 'next/navigation';
import { Menu, Bell, Moon, Sun, LogOut, User, ChevronDown, CheckCheck, CalendarClock, MessageSquare, Star, Info } from 'lucide-react';
import { useAppSelector, useAppDispatch } from '@/hooks/redux';
import { logout } from '@/store/slices/authSlice';
import { toggleSidebar } from '@/store/slices/uiSlice';
import { fetchNotifications, addNotification, markAsRead, markAllAsRead } from '@/store/slices/notificationSlice';
import { authApi } from '@/lib/api';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { connectSocket } from '@/lib/socket';
import { formatArabicDate } from '@/lib/utils';
import type { INotification } from '@/types';

const notifIcons: Record<string, any> = {
  appointment: CalendarClock,
  message: MessageSquare,
  review: Star,
  reminder: Info,
  system: Info,
};

export function Header() {
  const [showDropdown, setShowDropdown] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const { ar: hospitalName } = useHospitalNames();
  const { user } = useAppSelector((state) => state.auth);
  const { notifications, unreadCount, loading } = useAppSelector((state) => state.notifications);
  const dispatch = useAppDispatch();
  const router = useRouter();
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!user) return;
    dispatch(fetchNotifications());
    const socket = connectSocket(user._id);
    socket.on('newNotification', (notif: INotification) => {
      dispatch(addNotification(notif));
    });
    return () => { socket.off('newNotification'); };
  }, [user, dispatch]);

  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        setShowNotifications(false);
      }
    };
    if (showNotifications) document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, [showNotifications]);

  const getDashboardLink = () => {
    if (!user) return '/login';
    switch (user.role) {
      case 'doctor': return '/doctor/dashboard';
      case 'patient': return '/dashboard';
      case 'hospital_admin':
        return '/admin/dashboard';
      default: return '/login';
    }
  };

  const handleLogout = async () => {
    /* End the session on the server (clears the httpOnly cookie and revokes the
       token) before dropping local state. */
    try {
      await authApi.logout();
    } catch {
      /* already signed out */
    }
    dispatch(logout());
    router.push('/login');
  };

  const typeLabel: Record<string, string> = {
    appointment: 'موعد',
    message: 'رسالة',
    review: 'تقييم',
    reminder: 'تذكير',
    system: 'النظام',
  };

  return (
    <header className="sticky top-0 z-40 w-full border-b border-border/60 bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
      <div className="flex h-16 items-center justify-between px-4 md:px-6">
        <div className="flex items-center gap-3">
          <button className="lg:hidden p-2 hover:bg-muted rounded-lg transition-colors" onClick={() => dispatch(toggleSidebar())}>
            <Menu className="h-5 w-5" />
          </button>
          <Link href={getDashboardLink()} className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-lg bg-primary flex items-center justify-center">
              <span className="text-white text-sm font-bold">DZ</span>
            </div>
            <span className="text-lg font-bold text-primary hidden sm:inline">
              {hospitalName}
            </span>
          </Link>
        </div>

        <div className="flex items-center gap-1.5">
          <div className="relative" ref={panelRef}>
            <button
              onClick={() => setShowNotifications(!showNotifications)}
              className="relative p-2 hover:bg-muted rounded-lg transition-colors"
            >
              <Bell className="h-5 w-5 text-muted-foreground" />
              {unreadCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 bg-destructive text-white text-[10px] rounded-full h-4 w-4 flex items-center justify-center font-medium">
                  {unreadCount}
                </span>
              )}
            </button>

            {showNotifications && (
              <div className="absolute left-0 mt-2 w-80 sm:w-96 bg-background border border-border/60 rounded-xl shadow-lg z-50 animate-scale-in max-h-[70vh] flex flex-col">
                <div className="flex items-center justify-between px-4 py-3 border-b border-border/60">
                  <h3 className="font-semibold text-sm">الإشعارات</h3>
                  {unreadCount > 0 && (
                    <button onClick={() => dispatch(markAllAsRead())} className="text-xs text-primary hover:underline flex items-center gap-1">
                      <CheckCheck className="h-3 w-3" />تحديد الكل كمقروء
                    </button>
                  )}
                </div>

                <div className="flex-1 overflow-y-auto">
                  {notifications.length === 0 ? (
                    <div className="py-12 text-center text-muted-foreground">
                      <Bell className="h-8 w-8 mx-auto mb-2 opacity-30" />
                      <p className="text-sm">لا توجد إشعارات</p>
                    </div>
                  ) : (
                    notifications.map((n) => {
                      const Icon = notifIcons[n.type] || Bell;
                      return (
                        <button
                          key={n._id}
                          onClick={() => {
                            if (!n.isRead) dispatch(markAsRead(n._id));
                            setShowNotifications(false);
                            if (n.relatedId) {
                              if (n.type === 'appointment') router.push('/appointments');
                              else if (n.type === 'message') router.push('/messages');
                            }
                          }}
                          className={`w-full text-right px-4 py-3 hover:bg-muted/40 transition-colors flex gap-3 border-b border-border/40 last:border-0 ${!n.isRead ? 'bg-primary/[0.03]' : ''}`}
                        >
                          <div className={`h-8 w-8 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${n.isRead ? 'bg-muted' : 'bg-primary/10'}`}>
                            <Icon className={`h-4 w-4 ${n.isRead ? 'text-muted-foreground' : 'text-primary'}`} />
                          </div>
                          <div className="flex-1 min-w-0 text-right">
                            <div className="flex items-center gap-2">
                              <p className={`text-sm ${n.isRead ? 'text-muted-foreground' : 'font-medium'} truncate`}>{n.title}</p>
                              <span className={`text-[10px] px-1.5 py-0.5 rounded-full shrink-0 ${n.isRead ? 'bg-muted text-muted-foreground' : 'bg-primary/10 text-primary'}`}>{typeLabel[n.type]}</span>
                            </div>
                            <p className="text-xs text-muted-foreground mt-0.5 line-clamp-2">{n.message}</p>
                            <p className="text-[10px] text-muted-foreground/50 mt-1">{formatArabicDate(n.createdAt)}</p>
                          </div>
                          {!n.isRead && <span className="h-1.5 w-1.5 rounded-full bg-primary shrink-0 mt-2" />}
                        </button>
                      );
                    })
                  )}
                </div>

                {notifications.length > 0 && (
                  <div className="px-4 py-2.5 border-t border-border/60 text-center">
                    <button onClick={() => { setShowNotifications(false); router.push('/notifications'); }} className="text-xs text-primary hover:underline">
                      عرض كل الإشعارات
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          <button
            onClick={() => {
              document.documentElement.classList.toggle('dark');
              localStorage.setItem('theme', document.documentElement.classList.contains('dark') ? 'dark' : 'light');
            }}
            className="p-2 hover:bg-muted rounded-lg transition-colors"
          >
            <Sun className="h-5 w-5 text-muted-foreground rotate-0 scale-100 transition-all dark:rotate-90 dark:scale-0" />
            <Moon className="absolute inset-0 h-5 w-5 m-auto rotate-90 scale-0 transition-all dark:rotate-0 dark:scale-100 text-muted-foreground" />
          </button>

          {user ? (
            <div className="relative">
              <button
                onClick={() => setShowDropdown(!showDropdown)}
                className="flex items-center gap-2 p-1.5 hover:bg-muted rounded-lg transition-colors"
              >
                <Avatar src={user.avatar} alt={user.name} fallback={user.name.charAt(0)} size="sm" />
                <span className="hidden md:inline text-sm font-medium">{user.name}</span>
                <ChevronDown className="h-4 w-4 text-muted-foreground hidden md:block" />
              </button>

              {showDropdown && (
                <>
                  <div className="fixed inset-0 z-10" onClick={() => setShowDropdown(false)} />
                  <div className="absolute left-0 mt-2 w-56 bg-background border border-border/60 rounded-xl shadow-lg z-20 animate-scale-in py-1">
                    <div className="px-4 py-3 border-b border-border/60">
                      <p className="text-sm font-medium">{user.name}</p>
                      <p className="text-xs text-muted-foreground">{user.email}</p>
                    </div>
                    <Link
                      href="/profile"
                      className="flex items-center gap-2 px-4 py-2.5 text-sm hover:bg-muted transition-colors"
                      onClick={() => setShowDropdown(false)}
                    >
                      <User className="h-4 w-4 text-muted-foreground" />
                      الملف الشخصي
                    </Link>
                    <button
                      onClick={handleLogout}
                      className="flex items-center gap-2 px-4 py-2.5 text-sm hover:bg-muted transition-colors w-full text-destructive"
                    >
                      <LogOut className="h-4 w-4" />
                      تسجيل خروج
                    </button>
                  </div>
                </>
              )}
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <Button variant="ghost" onClick={() => router.push('/login')}>تسجيل دخول</Button>
              <Button onClick={() => router.push('/register')}>إنشاء حساب</Button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
