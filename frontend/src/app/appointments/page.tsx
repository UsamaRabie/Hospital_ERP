'use client';

import { useState, useEffect, useRef } from 'react';
import { Calendar, Clock, ChevronRight, ChevronLeft, User, CheckCircle, XCircle, AlertCircle, Phone, Stethoscope, Star, ListOrdered, MapPin, Info } from 'lucide-react';
import { getSocket, connectSocket } from '@/lib/socket';
import { DashboardLayout } from '@/components/shared/DashboardLayout';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/modal';
import { Avatar } from '@/components/ui/avatar';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { appointmentApi, reviewApi } from '@/lib/api';
import { useAppSelector } from '@/hooks/redux';
import { formatArabicDate, formatTime12h, translateStatus, getStatusColor, formatPrice, translateRelation } from '@/lib/utils';
import { IAppointment } from '@/types';
import toast from 'react-hot-toast';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

interface WeeklySlot {
  startTime: string; endTime: string; date?: string; isBooked: boolean;
  appointment: {
    _id: string; status: string; patientId: string; patientName: string;
    patientAvatar?: string; patientPhone?: string; reason?: string; queueNumber?: number;
    familyMemberId?: string; familyMemberName?: string; familyMemberRelation?: string;
  } | null;
}

interface WeeklyDay {
  date: string; dayName: string; isAvailable: boolean; slots: WeeklySlot[];
}

export default function AppointmentsPage() {
  const { user } = useAppSelector((state) => state.auth);
  const isDoctor = user?.role === 'doctor';
  const router = useRouter();

  // --- Patient state ---
  const [appointments, setAppointments] = useState<IAppointment[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [showCancelModal, setShowCancelModal] = useState<string | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [showReviewModal, setShowReviewModal] = useState<IAppointment | null>(null);
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [actionLoading, setActionLoading] = useState(false);

  // --- Doctor state ---
  const [weeklyView, setWeeklyView] = useState<WeeklyDay[]>([]);
  const [weeklyLoading, setWeeklyLoading] = useState(true);
  const [showRequestModal, setShowRequestModal] = useState<WeeklySlot | null>(null);
  const [selectedDay, setSelectedDay] = useState<WeeklyDay | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (isDoctor) loadWeeklyView();
  }, []);

  useEffect(() => {
    if (!isDoctor) loadAppointments();
  }, [filter, page]);

  useEffect(() => {
    const socket = connectSocket(user?._id || '') || getSocket();
    if (!socket) return;
    const handler = (data: { appointmentId: string; queueNumber: number }) => {
      setAppointments((prev) =>
        prev.map((a) => (a._id === data.appointmentId ? { ...a, queueNumber: data.queueNumber } : a))
      );
    };
    socket.on('queueUpdated', handler);
    return () => { socket.off('queueUpdated', handler); };
  }, [user?._id]);

  const loadWeeklyView = async () => {
    setWeeklyLoading(true);
    try {
      const { doctorApi } = await import('@/lib/api');
      const res = await doctorApi.getWeeklyView();
      setWeeklyView(res.data.weeklyView);
    } catch (error) { console.error(error); toast.error('فشل تحميل المواعيد'); }
    finally { setWeeklyLoading(false); }
  };

  const loadAppointments = async () => {
    setLoading(true);
    try {
      const { doctorApi } = await import('@/lib/api');
      if (user?.role === 'doctor') {
        const params: Record<string, string | number> = { page, limit: 10 };
        if (filter) params.status = filter;
        const res = await doctorApi.getAppointments(params);
        setAppointments(res.data.appointments);
        setTotalPages(res.data.pagination.pages);
      } else {
        const params: Record<string, string | number> = { page, limit: 10 };
        if (filter) params.status = filter;
        const res = await appointmentApi.getMyAppointments(params);
        setAppointments(res.data.appointments);
        setTotalPages(res.data.pagination.pages);
      }
    } catch (error) { console.error(error); }
    finally { setLoading(false); }
  };

  const handleCancel = async () => {
    if (!showCancelModal) return;
    setActionLoading(true);
    try {
      await appointmentApi.cancel(showCancelModal, cancelReason);
      toast.success('تم إلغاء الموعد بنجاح');
      setShowCancelModal(null); setCancelReason(''); loadAppointments();
    } catch (error) { console.error(error); }
    finally { setActionLoading(false); }
  };

  const handleReview = async () => {
    if (!showReviewModal || rating === 0) { toast.error('يرجى اختيار تقييم'); return; }
    try {
      const doctor = showReviewModal.doctor as any;
      await reviewApi.create({
        doctorId: doctor._id,
        appointmentId: showReviewModal._id,
        rating,
        comment,
        ...(showReviewModal.familyMemberName ? {
          familyMemberName: showReviewModal.familyMemberName,
          familyMemberRelation: showReviewModal.familyMemberRelation,
        } : {}),
      });
      toast.success('تم إضافة التقييم بنجاح');
      setShowReviewModal(null); setRating(0); setComment('');
    } catch (error) { console.error(error); }
  };

  /* ERP: doctors are read-only here — status transitions live in the reception console */

  const getSlotStyle = (slot: WeeklySlot) => {
    if (!slot.isBooked) return 'bg-gray-100 dark:bg-gray-800 border-gray-200 dark:border-gray-700 hover:bg-gray-200 dark:hover:bg-gray-700';
    if (slot.appointment?.status === 'pending') return 'bg-yellow-50 dark:bg-yellow-900/20 border-yellow-300 dark:border-yellow-700 cursor-pointer hover:bg-yellow-100 dark:hover:bg-yellow-900/30';
    return 'bg-green-50 dark:bg-green-900/20 border-green-300 dark:border-green-700 cursor-pointer hover:bg-green-100 dark:hover:bg-green-900/30';
  };

  const handleSlotClick = (slot: WeeklySlot) => {
    if (!slot.isBooked) return;
    /* ERP: doctors cannot confirm/reject/cancel — reception owns transitions.
       Doctors can only view confirmed/completed appointments' patient files. */
    if (slot.appointment && ['confirmed', 'checked_in', 'in_consultation', 'completed'].includes(slot.appointment.status)) {
      const memberParam = slot.appointment.familyMemberId ? `?member=${slot.appointment.familyMemberId}` : '';
      router.push(`/patients/${slot.appointment.patientId}${memberParam}`);
    }
  };

  const scrollDays = (dir: number) => {
    if (scrollRef.current) {
      scrollRef.current.scrollBy({ left: dir * 320, behavior: 'smooth' });
    }
  };

  if (isDoctor) {
    return (
      <DashboardLayout>
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-3xl font-bold">المواعيد</h1>
              <p className="text-muted-foreground mt-1">عرض المواعيد اليومية والأسبوعية</p>
            </div>
            <Button variant="outline" size="sm" onClick={loadWeeklyView} loading={weeklyLoading}>
              <Clock className="h-4 w-4 ml-1" />تحديث
            </Button>
          </div>

          {weeklyLoading ? (
            <div className="flex gap-4 overflow-hidden">
              {[1, 2, 3, 4, 5].map((i) => (
                <div key={i} className="min-w-[280px] flex-shrink-0 space-y-3">
                  <Skeleton className="h-12 w-full rounded-xl" />
                  {[1, 2, 3, 4].map((j) => <Skeleton key={j} className="h-20 w-full rounded-xl" />)}
                </div>
              ))}
            </div>
          ) : (
            <div className="relative">
              <button onClick={() => scrollDays(-1)} className="absolute right-0 top-1/2 -translate-y-1/2 z-10 bg-background/80 backdrop-blur-sm rounded-full p-2 shadow-md border hover:bg-accent">
                <ChevronRight className="h-5 w-5" />
              </button>
              <button onClick={() => scrollDays(1)} className="absolute left-0 top-1/2 -translate-y-1/2 z-10 bg-background/80 backdrop-blur-sm rounded-full p-2 shadow-md border hover:bg-accent">
                <ChevronLeft className="h-5 w-5" />
              </button>
              <div ref={scrollRef} className="flex gap-4 overflow-x-auto pb-4 scroll-smooth no-scrollbar">
                {weeklyView.map((day) => (
                  <div key={day.date} className="min-w-[260px] flex-shrink-0">
                    <div className={`sticky top-0 z-10 rounded-t-xl p-3 text-center border ${day.isAvailable ? 'bg-primary/5 border-primary/20' : 'bg-muted border-dashed'}`}>
                      <p className="font-bold text-lg">{day.dayName}</p>
                      <p className="text-sm text-muted-foreground">{formatArabicDate(day.date)}</p>
                      {!day.isAvailable && (
                        <Badge variant="secondary" className="mt-1">يوم عطلة</Badge>
                      )}
                    </div>
                    <div className="space-y-2 mt-2">
                      {!day.isAvailable && (
                        <div className="p-4 text-center text-sm text-muted-foreground">
                          لا توجد مواعيد
                        </div>
                      )}
                      {day.slots.length === 0 && day.isAvailable && (
                        <div className="p-4 text-center text-sm text-muted-foreground">
                          لا توجد مواعيد متاحة
                        </div>
                      )}
                      {day.slots.map((slot, idx) => (
                        <div
                          key={idx}
                          onClick={() => handleSlotClick(slot)}
                          className={`rounded-xl border p-3 transition-colors ${getSlotStyle(slot)}`}
                        >
                          <div className="flex items-center justify-between mb-2">
                            <span className="text-sm font-semibold flex items-center gap-1">
                              <Clock className="h-3.5 w-3.5" />
                              {formatTime12h(slot.startTime)} - {formatTime12h(slot.endTime)}
                            </span>
                            {!slot.isBooked && (
                              <Badge variant="outline" className="text-xs">متاح</Badge>
                            )}
                            {slot.isBooked && slot.appointment?.status === 'pending' && (
                              <Badge className="bg-yellow-500 text-white text-xs">بانتظار موافقة الاستقبال</Badge>
                            )}
                            {slot.isBooked && (slot.appointment?.status === 'confirmed' || slot.appointment?.status === 'completed') && (
                              <div className="flex items-center gap-1">
                                {slot.appointment?.status === 'completed' ? (
                                  <Badge className="bg-blue-600 text-white text-xs">تم الكشف</Badge>
                                ) : (
                                  <Badge className="bg-green-600 text-white text-xs">مؤكد</Badge>
                                )}
                              </div>
                            )}
                          </div>
                          {slot.isBooked && slot.appointment && (
                            <div className="flex items-center gap-2 mt-1">
                              <Avatar
                                src={slot.appointment.patientAvatar}
                                alt={slot.appointment.patientName}
                                fallback={slot.appointment.patientName.charAt(0)}
                                size="sm"
                              />
                              <div className="min-w-0 flex-1">
                                <p className="text-sm font-medium truncate">{slot.appointment.patientName}</p>
                                {slot.appointment.familyMemberName && (
                                  <p className="text-xs text-primary truncate">
                                    لصالح: {slot.appointment.familyMemberName}{slot.appointment.familyMemberRelation ? ` (${translateRelation(slot.appointment.familyMemberRelation)})` : ''}
                                  </p>
                                )}
                                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                                  {slot.appointment.patientPhone && (
                                    <span className="flex items-center gap-0.5" dir="ltr">
                                      <Phone className="h-3 w-3" />{slot.appointment.patientPhone}
                                    </span>
                                  )}
                                  {slot.appointment.queueNumber && (
                                    <span className="flex items-center gap-0.5">
                                      <ListOrdered className="h-3 w-3" />#{slot.appointment.queueNumber}
                                    </span>
                                  )}
                                </div>
                              </div>
                              <ChevronLeft className={`h-4 w-4 flex-shrink-0 ${slot.appointment?.status === 'pending' ? 'text-yellow-600' : 'text-green-600'}`} />
                            </div>
                          )}
                          {!slot.isBooked && (
                            <p className="text-xs text-muted-foreground">فترة متاحة</p>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <Modal isOpen={!!showRequestModal} onClose={() => setShowRequestModal(null)} title="طلب موعد" size="md">
          {showRequestModal?.appointment && (
            <div className="space-y-5">
              <div className="flex items-center gap-4 p-4 rounded-xl bg-yellow-50 dark:bg-yellow-900/10 border border-yellow-200 dark:border-yellow-800">
                <Avatar src={showRequestModal.appointment.patientAvatar} alt={showRequestModal.appointment.patientName} fallback={showRequestModal.appointment.patientName.charAt(0)} size="lg" />
                <div>
                  <h3 className="font-bold text-lg">{showRequestModal.appointment.patientName}</h3>
                  {showRequestModal.appointment.patientPhone && (
                    <p className="text-sm text-muted-foreground flex items-center gap-1" dir="ltr">
                      <Phone className="h-3.5 w-3.5" />{showRequestModal.appointment.patientPhone}
                    </p>
                  )}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div className="p-3 rounded-lg bg-muted">
                  <span className="text-muted-foreground">التاريخ</span>
                  {showRequestModal.date && <p className="font-semibold">{formatArabicDate(showRequestModal.date)}</p>}
                </div>
                <div className="p-3 rounded-lg bg-muted">
                  <span className="text-muted-foreground">الوقت</span>
                  <p className="font-semibold">{formatTime12h(showRequestModal.startTime)} - {formatTime12h(showRequestModal.endTime)}</p>
                </div>
                {showRequestModal.appointment.queueNumber && (
                  <div className="p-3 rounded-lg bg-muted">
                    <span className="text-muted-foreground">رقم الدور</span>
                    <p className="font-semibold text-primary">#{showRequestModal.appointment.queueNumber}</p>
                  </div>
                )}
                <div className="p-3 rounded-lg bg-muted">
                  <span className="text-muted-foreground">الحالة</span>
                  <Badge className="bg-yellow-500 text-white">بانتظار التأكيد</Badge>
                </div>
              </div>
              {showRequestModal.appointment.reason && (
                <div className="p-3 rounded-lg bg-muted">
                  <span className="text-sm text-muted-foreground">سبب الزيارة</span>
                  <p className="mt-1">{showRequestModal.appointment.reason}</p>
                </div>
              )}
              <div className="flex items-start gap-2 p-3 rounded-lg bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 text-sm text-blue-800 dark:text-blue-300">
                <Info className="h-4 w-4 mt-0.5 shrink-0" />
                <p>تأكيد المواعيد يتم من قبل موظفي الاستقبال فقط. يمكنك توثيق الزيارة من طابور الكشوفات بعد حضور المريض.</p>
              </div>
              <div className="flex gap-3">
                <Button variant="outline" className="flex-1" onClick={() => setShowRequestModal(null)}>إغلاق</Button>
              </div>
            </div>
          )}
        </Modal>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div><h1 className="text-3xl font-bold">المواعيد</h1><p className="text-muted-foreground mt-1">عرض وإدارة جميع المواعيد</p></div>
          <Select options={[{ value: '', label: 'الكل' }, { value: 'pending', label: 'قيد الانتظار' }, { value: 'confirmed', label: 'مؤكدة' }, { value: 'completed', label: 'مكتملة' }, { value: 'cancelled', label: 'ملغية' }]} value={filter} onChange={(e) => { setFilter(e.target.value); setPage(1); }} className="w-40" />
        </div>
        {loading ? (
          <div className="space-y-4">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-28 w-full rounded-xl" />)}</div>
        ) : appointments.length === 0 ? (
          <div className="text-center py-16"><Calendar className="h-16 w-16 mx-auto mb-4 text-muted-foreground/50" /><h3 className="text-xl font-semibold mb-2">لا توجد مواعيد</h3><p className="text-muted-foreground">لم تقم بحجز أي موعد بعد</p></div>
        ) : (
          <div className="space-y-4">
            {appointments.map((appointment) => {
              const doctor = appointment.doctor as any;
              const patient = appointment.patient as any;
              const displayUser = isDoctor ? patient : doctor;
              const displayName = isDoctor ? patient?.user?.name || 'مريض' : `د. ${doctor?.user?.name || 'طبيب'}`;
              const displaySpecialty = isDoctor ? '' : doctor?.specialty;
              const displayLocation = isDoctor ? '' : doctor?.clinicLocation;
              return (
                <Card key={appointment._id} className="card-hover"><CardContent className="p-4 md:p-6">
                  <div className="flex flex-col md:flex-row items-start gap-4">
                    <Avatar src={displayUser?.user?.avatar} alt={displayName} fallback={displayName.charAt(0)} size="lg" />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-4">
                        <div>
                          <h3 className="font-semibold text-lg">{displayName}</h3>
                          {displaySpecialty && <p className="text-sm text-primary">{displaySpecialty}</p>}
                          {appointment.familyMemberName && (
                            <p className="text-xs text-primary mt-1">
                              لصالح: {appointment.familyMemberName}
                              {appointment.familyMemberRelation ? ` (${translateRelation(appointment.familyMemberRelation)})` : ''}
                            </p>
                          )}
                          {isDoctor && patient?.user?.name && (
                            <Link href={`/patients/${patient?._id}${appointment.familyMemberId ? `?member=${appointment.familyMemberId}` : ''}`} className="text-xs text-primary hover:underline inline-flex items-center gap-1 mt-1">
                              <User className="h-3 w-3" />الملف الطبي للمريض
                            </Link>
                          )}
                        </div>
                        <Badge className={getStatusColor(appointment.status)}>{translateStatus(appointment.status)}</Badge>
                      </div>
                      <div className="flex flex-wrap gap-4 mt-3 text-sm text-muted-foreground">
                        <span className="flex items-center gap-1"><Calendar className="h-4 w-4" />{formatArabicDate(appointment.date)}</span>
                        <span className="flex items-center gap-1"><Clock className="h-4 w-4" />{formatTime12h(appointment.startTime)} - {formatTime12h(appointment.endTime)}</span>
                        {displayLocation && <span className="flex items-center gap-1"><MapPin className="h-4 w-4" />{displayLocation}</span>}
                        {appointment.queueNumber && !isDoctor && (
                          <span className="flex items-center gap-1"><ListOrdered className="h-4 w-4 text-primary" />رقم الدور: {appointment.queueNumber}</span>
                        )}
                        <span className="font-semibold text-primary">{formatPrice(appointment.amount)}</span>
                      </div>
                    </div>
                    <div className="flex gap-2 flex-wrap">
                      {!isDoctor && (appointment.status === 'pending' || appointment.status === 'confirmed') && (
                        <Button variant="destructive" size="sm" onClick={() => setShowCancelModal(appointment._id)}><XCircle className="h-4 w-4 ml-1" />إلغاء</Button>
                      )}
                      {!isDoctor && appointment.status === 'completed' && (
                        <Button variant="outline" size="sm" onClick={() => setShowReviewModal(appointment)}><Star className="h-4 w-4 ml-1" />تقييم</Button>
                      )}
                    </div>
                  </div>
                  {appointment.reason && (<div className="mt-3 p-3 rounded-lg bg-muted text-sm"><span className="font-medium">سبب الزيارة: </span>{appointment.reason}</div>)}
                  {appointment.treatment && (
                    <div className="mt-3 p-3 rounded-lg bg-green-50 dark:bg-green-950/30 border-r-4 border-green-500 text-sm">
                      <span className="font-medium flex items-center gap-1"><Stethoscope className="h-4 w-4 text-green-600" />العلاج / الوصفة:</span>
                      <p className="mt-1 text-muted-foreground whitespace-pre-wrap">{appointment.treatment}</p>
                    </div>
                  )}
                </CardContent></Card>
              );
            })}
          </div>
        )}
        {totalPages > 1 && (
          <div className="flex items-center justify-center gap-2">
            <Button variant="outline" size="sm" onClick={() => setPage(Math.max(1, page - 1))} disabled={page === 1}><ChevronRight className="h-4 w-4" /></Button>
            {Array.from({ length: totalPages }, (_, i) => i + 1).map((p) => (<Button key={p} variant={p === page ? 'default' : 'outline'} size="sm" onClick={() => setPage(p)}>{p}</Button>))}
            <Button variant="outline" size="sm" onClick={() => setPage(Math.min(totalPages, page + 1))} disabled={page === totalPages}><ChevronLeft className="h-4 w-4" /></Button>
          </div>
        )}
      </div>
      <Modal isOpen={!!showCancelModal} onClose={() => { setShowCancelModal(null); setCancelReason(''); }} title="إلغاء الموعد" size="sm">
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">هل أنت متأكد من إلغاء هذا الموعد؟</p>
          <textarea className="w-full rounded-lg border border-input bg-background p-3 text-sm rtl-input min-h-[80px]" placeholder="سبب الإلغاء (اختياري)" value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} />
          <div className="flex gap-3"><Button variant="outline" className="flex-1" onClick={() => { setShowCancelModal(null); setCancelReason(''); }}>تراجع</Button><Button variant="destructive" className="flex-1" onClick={handleCancel} loading={actionLoading}>تأكيد الإلغاء</Button></div>
        </div>
      </Modal>
      <Modal isOpen={!!showReviewModal} onClose={() => { setShowReviewModal(null); setRating(0); setComment(''); }} title="تقييم الطبيب" size="md">
        <div className="space-y-6">
          <div className="text-center">
            {showReviewModal?.familyMemberName && (
              <p className="text-sm text-primary mb-2">
                تقييم لصالح: {showReviewModal.familyMemberName}
                {showReviewModal.familyMemberRelation ? ` (${translateRelation(showReviewModal.familyMemberRelation)})` : ''}
              </p>
            )}
            <p className="mb-3 text-muted-foreground">كيف كانت تجربتك مع الطبيب؟</p>
            <div className="flex justify-center gap-2">{[1, 2, 3, 4, 5].map((star) => (<button key={star} onClick={() => setRating(star)} className="transition-transform hover:scale-110"><Star className={`h-10 w-10 ${star <= rating ? 'text-yellow-500 fill-yellow-500' : 'text-gray-300'}`} /></button>))}</div>
          </div>
          <div><label className="block text-sm font-medium mb-1.5">التعليق</label><textarea className="w-full rounded-lg border border-input bg-background p-3 text-sm rtl-input min-h-[100px]" placeholder="اكتب تجربتك مع الطبيب..." value={comment} onChange={(e) => setComment(e.target.value)} /></div>
          <Button className="w-full" onClick={handleReview}>إرسال التقييم</Button>
        </div>
      </Modal>
    </DashboardLayout>
  );
}
