'use client';

import { useState, useEffect } from 'react';
import { Modal } from '@/components/ui/modal';
import { Button } from '@/components/ui/button';
import { Star } from 'lucide-react';
import { appointmentApi, reviewApi } from '@/lib/api';
import toast from 'react-hot-toast';
import { useAppSelector } from '@/hooks/redux';

const SKIPPED_KEY = 'doctorzone_skipped_reviews';

function getSkipped(): string[] {
  try { return JSON.parse(localStorage.getItem(SKIPPED_KEY) || '[]'); } catch { return []; }
}

function saveSkipped(id: string) {
  const skipped = getSkipped();
  if (!skipped.includes(id)) {
    skipped.push(id);
    localStorage.setItem(SKIPPED_KEY, JSON.stringify(skipped));
  }
}

export function ReviewPrompt() {
  const { user } = useAppSelector((state) => state.auth);
  const [pendingReviews, setPendingReviews] = useState<any[]>([]);
  const [showModal, setShowModal] = useState(false);
  const [current, setCurrent] = useState<any>(null);
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!user || user.role !== 'patient') return;
    appointmentApi.getPendingReviews().then((res) => {
      const skipped = getSkipped();
      const filtered = (res.data.pendingReviews || []).filter((r: any) => !skipped.includes(r._id));
      if (filtered.length > 0) {
        setPendingReviews(filtered);
        setCurrent(filtered[0]);
        setTimeout(() => setShowModal(true), 2000);
      }
    }).catch(() => {});
  }, [user]);

  const submitReview = async () => {
    if (!rating) { toast.error('اختر تقييماً'); return; }
    setLoading(true);
    try {
      await reviewApi.create({ doctorId: current.doctor._id, rating, comment });
      toast.success('تم إرسال تقييمك');
      setShowModal(false);
      const remaining = pendingReviews.slice(1);
      setPendingReviews(remaining);
      if (remaining.length > 0) {
        setCurrent(remaining[0]);
        setRating(0);
        setComment('');
        setTimeout(() => setShowModal(true), 1000);
      }
    } catch (e) { console.error(e); }
    finally { setLoading(false); }
  };

  const skip = () => {
    saveSkipped(current._id);
    setShowModal(false);
    const remaining = pendingReviews.filter((r) => r._id !== current._id);
    setPendingReviews(remaining);
    if (remaining.length > 0) {
      setCurrent(remaining[0]);
      setRating(0);
      setComment('');
    }
  };

  if (!current) return null;
  const doctor = current.doctor || {};
  const doctorUser = doctor.user || {};

  return (
    <Modal isOpen={showModal} onClose={skip} title="تقييم زيارة" size="md">
      <div className="space-y-6 text-center">
        <p className="text-sm text-muted-foreground">كيف كانت زيارتك لد.</p>
        <p className="font-bold text-lg">{doctorUser.name}</p>
        <div className="flex items-center justify-center gap-2">
          {[1, 2, 3, 4, 5].map((star) => (
            <button key={star} type="button" onClick={() => setRating(star)} className="transition-transform hover:scale-110">
              <Star className={`h-10 w-10 ${star <= rating ? 'text-yellow-500 fill-yellow-500' : 'text-gray-300'}`} />
            </button>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">{['', 'سيء', 'مقبول', 'جيد', 'جيد جداً', 'ممتاز'][rating]}</p>
        <textarea className="w-full rounded-lg border border-input bg-background p-3 text-sm rtl-input min-h-[80px]" placeholder="اكتب رأيك..." value={comment} onChange={(e) => setComment(e.target.value)} />
        <div className="flex gap-3">
          <Button variant="outline" className="flex-1" onClick={skip}>تخطي</Button>
          <Button className="flex-1" onClick={submitReview} loading={loading}>إرسال</Button>
        </div>
      </div>
    </Modal>
  );
}
