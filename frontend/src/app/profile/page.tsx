'use client';

import { useState, useEffect } from 'react';
import { User, Send, Unlink, CheckCircle } from 'lucide-react';
import { DashboardLayout } from '@/components/shared/DashboardLayout';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { Avatar } from '@/components/ui/avatar';
import { useAppSelector, useAppDispatch } from '@/hooks/redux';
import { setUser } from '@/store/slices/authSlice';
import { authApi, patientApi, doctorApi, telegramApi } from '@/lib/api';
import { specialties, bloodGroups } from '@/lib/utils';
import { IDoctor } from '@/types';
import toast from 'react-hot-toast';

export default function ProfilePage() {
  const { user } = useAppSelector((state) => state.auth);
  const dispatch = useAppDispatch();
  const [doctor, setDoctor] = useState<IDoctor | null>(null);
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState({
    name: user?.name || '', email: user?.email || '', phone: user?.phone || '',
    dateOfBirth: '', gender: '', bloodGroup: '',
    specialty: '', qualifications: '', certifications: '', experience: 0, bio: '', clinicLocation: '', consultationFee: 0,
  });
  const [avatarFile, setAvatarFile] = useState<File | null>(null);

  const [tgStatus, setTgStatus] = useState<{ linked: boolean; username: string | null; linkedAt: string | null } | null>(null);
  const [tgLoading, setTgLoading] = useState(false);
  const [tgLoadingUnlink, setTgLoadingUnlink] = useState(false);
  const [tgTestLoading, setTgTestLoading] = useState(false);

  useEffect(() => {
    if (user) {
      setFormData((prev) => ({ ...prev, name: user.name, email: user.email, phone: user.phone || '' }));
      if (user.role === 'doctor') loadDoctorProfile();
      if (user.role === 'patient') loadPatientProfile();
      loadTelegramStatus();
    }
  }, [user]);

  const loadDoctorProfile = async () => {
    try {
      const res = await doctorApi.getMyProfile();
      const doc = res.data.doctor;
      setDoctor(doc);
      setFormData((prev) => ({ ...prev, specialty: doc?.specialty || '', qualifications: doc?.qualifications?.join(', ') || '', certifications: doc?.certifications?.join(', ') || '', experience: doc?.experience || 0, bio: doc?.bio || '', clinicLocation: doc?.clinicLocation || '', consultationFee: doc?.consultationFee || 0 }));
    } catch (error) { console.error(error); }
  };

  const loadPatientProfile = async () => {
    try {
      const res = await patientApi.getMyProfile();
      const p = res.data.patient;
      if (p) {
        setFormData((prev) => ({
          ...prev,
          phone: prev.phone || (p.user as any)?.phone || '',
          dateOfBirth: p.dateOfBirth ? new Date(p.dateOfBirth).toISOString().split('T')[0] : '',
          gender: p.gender || '',
          bloodGroup: p.bloodGroup || '',
        }));
      }
    } catch (error) { console.error(error); }
  };

  const loadTelegramStatus = async () => {
    try {
      const res = await telegramApi.getStatus();
      setTgStatus(res.data);
    } catch (error) { console.error(error); }
  };

  const handleConnectTelegram = async () => {
    setTgLoading(true);
    try {
      const res = await telegramApi.generateLink();
      console.log('[TG] Generated link:', res.data.link);
      window.open(res.data.link, '_blank');
      toast.success('تم فتح Telegram. اضغط "Start" لربط الحساب.');
      setTimeout(() => loadTelegramStatus(), 5000);
    } catch (error) {
      toast.error('فشل إنشاء رابط الربط');
    } finally {
      setTgLoading(false);
    }
  };

  const handleUnlinkTelegram = async () => {
    setTgLoadingUnlink(true);
    try {
      await telegramApi.unlink();
      setTgStatus({ linked: false, username: null, linkedAt: null });
      toast.success('تم إلغاء الربط بنجاح');
    } catch (error) {
      toast.error('فشل إلغاء الربط');
    } finally {
      setTgLoadingUnlink(false);
    }
  };

  const handleTestTelegram = async () => {
    setTgTestLoading(true);
    try {
      await telegramApi.test();
      toast.success('تم إرسال رسالة الاختبار. تحقق من Telegram.');
    } catch (error) {
      toast.error('فشل إرسال رسالة الاختبار');
    } finally {
      setTgTestLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const form = new FormData();
      form.append('name', formData.name);
      form.append('phone', formData.phone);
      if (avatarFile) form.append('image', avatarFile);
      await authApi.updateProfile(form);

      if (user?.role === 'patient') {
        await patientApi.updateProfile({ dateOfBirth: formData.dateOfBirth || undefined, gender: formData.gender || undefined, bloodGroup: formData.bloodGroup || undefined });
      } else if (user?.role === 'doctor') {
        const docForm = new FormData();
        docForm.append('specialty', formData.specialty);
        docForm.append('qualifications', JSON.stringify(formData.qualifications.split(',').map((s) => s.trim())));
        docForm.append('certifications', JSON.stringify(formData.certifications.split(',').map((s) => s.trim())));
        docForm.append('experience', String(formData.experience));
        docForm.append('bio', formData.bio);
        docForm.append('clinicLocation', formData.clinicLocation);
        docForm.append('consultationFee', String(formData.consultationFee));
        await doctorApi.updateProfile(docForm);
      }

      if (user) {
        dispatch(setUser({ ...user, name: formData.name, phone: formData.phone }));
      }
      toast.success('تم تحديث الملف الشخصي بنجاح');
    } catch (error) { console.error(error); }
    finally { setLoading(false); }
  };

  const isDoctor = user?.role === 'doctor';

  return (
    <DashboardLayout>
      <div className="max-w-3xl mx-auto space-y-6">
        <div><h1 className="text-3xl font-bold">الملف الشخصي</h1><p className="text-muted-foreground mt-1">إدارة معلوماتك الشخصية</p></div>
        <Card><CardHeader><CardTitle>المعلومات الأساسية</CardTitle></CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-6">
              <div className="flex items-center gap-6 mb-6">
                <div className="relative">
                  <Avatar src={user?.avatar} alt={user?.name || 'مستخدم'} fallback={(user?.name || 'م')[0]} size="xl" />
                  <label className="absolute bottom-0 right-0 p-1.5 bg-primary text-white rounded-full cursor-pointer hover:bg-primary/90">
                    <input type="file" className="hidden" accept="image/*" onChange={(e) => setAvatarFile(e.target.files?.[0] || null)} /><User className="h-3.5 w-3.5" />
                  </label>
                </div>
                <div><p className="font-semibold text-lg">{user?.name}</p><p className="text-sm text-muted-foreground">{user?.email}</p><p className="text-sm text-muted-foreground capitalize">{user?.role === 'patient' ? 'مريض' : 'طبيب'}</p></div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Input label="الاسم الكامل" value={formData.name} onChange={(e) => setFormData({ ...formData, name: e.target.value })} />
                <Input label="البريد الإلكتروني" value={formData.email} disabled />
                <Input label="رقم الهاتف" value={formData.phone} onChange={(e) => setFormData({ ...formData, phone: e.target.value })} placeholder="05xxxxxxxx" />
                {!isDoctor && (<><Input label="تاريخ الميلاد" type="date" value={formData.dateOfBirth} onChange={(e) => setFormData({ ...formData, dateOfBirth: e.target.value })} /><Select label="الجنس" options={[{ value: 'ذكر', label: 'ذكر' }, { value: 'أنثى', label: 'أنثى' }]} placeholder="اختر" value={formData.gender} onChange={(e) => setFormData({ ...formData, gender: e.target.value })} /><Select label="فصيلة الدم (اختياري)" options={bloodGroups.map((bg) => ({ value: bg, label: bg }))} placeholder="لا أعرف" value={formData.bloodGroup} onChange={(e) => setFormData({ ...formData, bloodGroup: e.target.value })} /></>)}
                {isDoctor && (<><Select label="التخصص" options={specialties} placeholder="اختر التخصص" value={formData.specialty} onChange={(e) => setFormData({ ...formData, specialty: e.target.value })} /><Input label="سنوات الخبرة" type="number" value={formData.experience} onChange={(e) => setFormData({ ...formData, experience: Number(e.target.value) })} /><Input label="رسوم الاستشارة" type="number" value={formData.consultationFee} onChange={(e) => setFormData({ ...formData, consultationFee: Number(e.target.value) })} /><Input label="موقع العيادة" value={formData.clinicLocation} onChange={(e) => setFormData({ ...formData, clinicLocation: e.target.value })} /></>)}
              </div>
              {isDoctor && (<><Input label="المؤهلات (افصل بينها بفاصلة)" value={formData.qualifications} onChange={(e) => setFormData({ ...formData, qualifications: e.target.value })} placeholder="بكالوريوس طب، ماجستير جراحة" /><Input label="الشهادات (افصل بينها بفاصلة)" value={formData.certifications} onChange={(e) => setFormData({ ...formData, certifications: e.target.value })} placeholder="البورد الأمريكي، الزمالة السعودية" /><div><label className="block text-sm font-medium mb-1.5">السيرة الذاتية</label><textarea className="w-full rounded-lg border border-input bg-background p-3 text-sm rtl-input min-h-[120px]" placeholder="اكتب سيرتك الذاتية..." value={formData.bio} onChange={(e) => setFormData({ ...formData, bio: e.target.value })} /></div></>)}
              <Button type="submit" className="w-full" loading={loading}>حفظ التغييرات</Button>
            </form>
          </CardContent>
        </Card>

        {!isDoctor && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Send className="h-5 w-5" />
              ربط Telegram
            </CardTitle>
          </CardHeader>
          <CardContent>
            {tgStatus?.linked ? (
              <div className="space-y-4">
                <div className="flex items-center gap-3 p-3 rounded-lg bg-green-50 dark:bg-green-950 border border-green-200 dark:border-green-800">
                  <CheckCircle className="h-5 w-5 text-green-600 dark:text-green-400 shrink-0" />
                  <div className="flex-1">
                    <p className="text-sm font-medium text-green-800 dark:text-green-200">حسابك مرتبط بـ Telegram</p>
                    <p className="text-xs text-green-600 dark:text-green-400">
                      @{tgStatus.username} • تم الربط: {tgStatus.linkedAt ? new Date(tgStatus.linkedAt).toLocaleDateString('ar-SA') : '—'}
                    </p>
                  </div>
                </div>
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleTestTelegram}
                    loading={tgTestLoading}
                    className="text-blue-600 hover:text-blue-700 hover:bg-blue-50 dark:hover:bg-blue-950"
                  >
                    اختبار البوت
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleUnlinkTelegram}
                    loading={tgLoadingUnlink}
                    className="text-red-600 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-950"
                  >
                    <Unlink className="h-4 w-4 ml-1" />
                    إلغاء الربط
                  </Button>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="p-3 rounded-lg bg-blue-50 dark:bg-blue-950 border border-blue-200 dark:border-blue-800">
                  <p className="text-sm text-blue-800 dark:text-blue-200">
                    اربط حسابك بـ Telegram لتلقي إشعارات المواعيد وإمكانية الإلغاء المباشر.
                  </p>
                </div>
                <Button onClick={handleConnectTelegram} loading={tgLoading} className="gap-2">
                  <Send className="h-4 w-4" />
                  ربط حساب Telegram
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
        )}

        {isDoctor && doctor && !doctor.isApproved && (<Card className="border-yellow-500 bg-yellow-50 dark:bg-yellow-950"><CardContent className="p-4 text-yellow-800 dark:text-yellow-200"><p className="font-medium">⏳ حسابك قيد المراجعة</p><p className="text-sm">سيتم مراجعة حسابك من قبل الإدارة وتفعيله قريباً</p></CardContent></Card>)}
      </div>
    </DashboardLayout>
  );
}
