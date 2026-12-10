'use client';

import { useEffect, useState } from 'react';
import { DashboardLayout } from '@/components/shared/DashboardLayout';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Avatar } from '@/components/ui/avatar';
import { authApi, adminApi, hospitalApi } from '@/lib/api';
import { useAppSelector } from '@/hooks/redux';
import { hasAnyPermission, PERMISSIONS } from '@/lib/permissions';
import { refreshHospitalNames } from '@/lib/useHospitalName';
import { Save, Camera, Lock, CheckCircle, AlertCircle, MessageSquare, Building2, Clock, Bell, Globe } from 'lucide-react';
import toast from 'react-hot-toast';

export const dynamic = 'force-dynamic';

const DAY_NAMES: { value: string; label: string }[] = [
  { value: 'saturday', label: 'السبت' },
  { value: 'sunday', label: 'الأحد' },
  { value: 'monday', label: 'الإثنين' },
  { value: 'tuesday', label: 'الثلاثاء' },
  { value: 'wednesday', label: 'الأربعاء' },
  { value: 'thursday', label: 'الخميس' },
  { value: 'friday', label: 'الجمعة' },
];

export default function AdminSettingsPage() {
  const user = useAppSelector((s) => s.auth.user);
  const canManageHospital = hasAnyPermission(user?.permissions, [PERMISSIONS.HOSPITAL_SETTINGS_MANAGE]);

  /* personal profile */
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [avatar, setAvatar] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  /* ERP hospital settings */
  const [settingsLoading, setSettingsLoading] = useState(true);
  const [savingHospital, setSavingHospital] = useState(false);
  const [hs, setHs] = useState<any>(null);

  /* legacy WhatsApp */
  const [whatsappNumber, setWhatsappNumber] = useState('');
  const [whatsappBusinessId, setWhatsappBusinessId] = useState('');
  const [whatsappToken, setWhatsappToken] = useState('');

  useEffect(() => {
    loadProfile();
    loadHospitalSettings();
    loadWhatsApp();
  }, []);

  const loadProfile = async () => {
    try {
      const res = await authApi.getMe();
      const u = res.data.user;
      setName(u.name || '');
      setEmail(u.email || '');
      setPhone(u.phone || '');
      setAvatar(u.avatar || '');
    } catch (error) { console.error(error); }
  };

  const loadHospitalSettings = async () => {
    try {
      const res = await hospitalApi.getSettings();
      const s = res.data.settings;
      if (s) {
        if (!s.workingHours || s.workingHours.length === 0) {
          s.workingHours = DAY_NAMES.map((d) => ({ day: d.value, isWorking: false, open: '08:00', close: '22:00' }));
        }
        setHs(s);
      }
    } catch (e) { console.error(e); }
    finally { setSettingsLoading(false); }
  };

  const loadWhatsApp = async () => {
    try {
      const res = await adminApi.getSettings();
      const s = res.data.settings;
      if (s) {
        setWhatsappNumber(s.whatsappNumber || '');
        setWhatsappBusinessId(s.whatsappBusinessId || '');
        setWhatsappToken(s.whatsappToken || '');
      }
    } catch (e) { console.error(e); }
  };

  const handleAvatarChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) setAvatarFile(file);
  };

  const handleUpdateProfile = async () => {
    setLoading(true);
    setMessage(null);
    try {
      const formData = new FormData();
      formData.append('name', name);
      formData.append('phone', phone);
      if (avatarFile) formData.append('avatar', avatarFile);
      await authApi.updateProfile(formData);
      setMessage({ type: 'success', text: 'تم تحديث البيانات بنجاح' });
      loadProfile();
    } catch (error: any) {
      setMessage({ type: 'error', text: error.response?.data?.message || 'حدث خطأ أثناء التحديث' });
    }
    setLoading(false);
  };

  const handleChangePassword = async () => {
    if (newPassword !== confirmPassword) {
      setMessage({ type: 'error', text: 'كلمة المرور الجديدة غير متطابقة مع التأكيد' });
      return;
    }
    if (newPassword.length < 6) {
      setMessage({ type: 'error', text: 'كلمة المرور الجديدة يجب أن تكون 6 أحرف على الأقل' });
      return;
    }
    setLoading(true);
    setMessage(null);
    try {
      const formData = new FormData();
      formData.append('name', name);
      formData.append('phone', phone);
      formData.append('currentPassword', currentPassword);
      formData.append('newPassword', newPassword);
      await authApi.updateProfile(formData);
      setMessage({ type: 'success', text: 'تم تغيير كلمة المرور بنجاح' });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (error: any) {
      setMessage({ type: 'error', text: error.response?.data?.message || 'حدث خطأ أثناء تغيير كلمة المرور' });
    }
    setLoading(false);
  };

  const updateHs = (patch: any) => setHs((prev: any) => ({ ...prev, ...patch }));

  const handleSaveHospital = async () => {
    setSavingHospital(true);
    try {
      await hospitalApi.updateSettings({
        name: hs.name,
        nameEn: hs.nameEn,
        phone: hs.phone,
        phoneSecondary: hs.phoneSecondary,
        email: hs.email,
        website: hs.website,
        address: hs.address,
        city: hs.city,
        country: hs.country,
        taxNumber: hs.taxNumber,
        workingHours: hs.workingHours,
        defaultSlotDuration: Number(hs.defaultSlotDuration),
        bookingLeadTimeMinutes: Number(hs.bookingLeadTimeMinutes),
        cancellationWindowHours: Number(hs.cancellationWindowHours),
        rescheduleWindowHours: Number(hs.rescheduleWindowHours),
        currency: hs.currency,
        notificationSettings: hs.notificationSettings,
        publicInfo: hs.publicInfo,
      });
      toast.success('تم حفظ إعدادات المستشفى');
      /* the name is printed in the header, footer and receipts */
      refreshHospitalNames();
      loadHospitalSettings();
    } catch { /* handled */ }
    finally { setSavingHospital(false); }
  };

  const handleSaveWhatsApp = async () => {
    try {
      await adminApi.updateSettings({ whatsappNumber, whatsappBusinessId, whatsappToken });
      toast.success('تم تحديث إعدادات الواتساب بنجاح');
    } catch (e) { console.error(e); toast.error('حدث خطأ'); }
  };

  return (
    <DashboardLayout allowedRoles={['hospital_admin']}>
      <div className="space-y-6 max-w-3xl">
        <h1 className="text-2xl font-bold">الإعدادات</h1>

        {message && (
          <div className={`flex items-center gap-2 p-3 rounded-lg text-sm ${message.type === 'success' ? 'bg-green-50 text-green-700 dark:bg-green-950/40 dark:text-green-300' : 'bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300'}`}>
            {message.type === 'success' ? <CheckCircle className="h-4 w-4" /> : <AlertCircle className="h-4 w-4" />}
            {message.text}
          </div>
        )}

        {/* ===== Hospital settings (ERP) ===== */}
        {canManageHospital && (
          settingsLoading ? (
            <Card><CardContent className="p-10 text-center"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto" /></CardContent></Card>
          ) : hs ? (
            <>
              <Card>
                <CardHeader><CardTitle className="text-lg flex items-center gap-2"><Building2 className="h-5 w-5 text-primary" /> هوية المستشفى</CardTitle></CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid grid-cols-2 gap-4">
                    <Input label="اسم المستشفى (عربي)" value={hs.name || ''} onChange={(e: any) => updateHs({ name: e.target.value })} />
                    <Input label="الاسم بالإنجليزية" dir="ltr" value={hs.nameEn || ''} onChange={(e: any) => updateHs({ nameEn: e.target.value })} />
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <Input label="الهاتف الرئيسي" dir="ltr" value={hs.phone || ''} onChange={(e: any) => updateHs({ phone: e.target.value })} />
                    <Input label="هاتف إضافي" dir="ltr" value={hs.phoneSecondary || ''} onChange={(e: any) => updateHs({ phoneSecondary: e.target.value })} />
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <Input label="البريد الإلكتروني" type="email" dir="ltr" value={hs.email || ''} onChange={(e: any) => updateHs({ email: e.target.value })} />
                    <Input label="الموقع الإلكتروني" dir="ltr" value={hs.website || ''} onChange={(e: any) => updateHs({ website: e.target.value })} />
                  </div>
                  <Input label="العنوان" value={hs.address || ''} onChange={(e: any) => updateHs({ address: e.target.value })} />
                  <div className="grid grid-cols-3 gap-4">
                    <Input label="المدينة" value={hs.city || ''} onChange={(e: any) => updateHs({ city: e.target.value })} />
                    <Input label="الدولة" value={hs.country || ''} onChange={(e: any) => updateHs({ country: e.target.value })} />
                    <Input label="الرقم الضريبي" dir="ltr" value={hs.taxNumber || ''} onChange={(e: any) => updateHs({ taxNumber: e.target.value })} />
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader><CardTitle className="text-lg flex items-center gap-2"><Clock className="h-5 w-5 text-primary" /> ساعات العمل وسياسات الحجز</CardTitle></CardHeader>
                <CardContent className="space-y-4">
                  <div className="space-y-2">
                    {(hs.workingHours || []).map((w: any, i: number) => (
                      <div key={w.day} className="flex flex-wrap items-center gap-3 p-3 border rounded-lg">
                        <label className="flex items-center gap-2 text-sm font-medium w-24">
                          <input
                            type="checkbox"
                            checked={w.isWorking}
                            onChange={(e) => updateHs({
                              workingHours: hs.workingHours.map((x: any, j: number) => j === i ? { ...x, isWorking: e.target.checked } : x),
                            })}
                            className="rounded"
                          />
                          {DAY_NAMES.find((d) => d.value === w.day)?.label || w.day}
                        </label>
                        {w.isWorking && (
                          <>
                            <input type="time" dir="ltr" value={w.open}
                              onChange={(e) => updateHs({ workingHours: hs.workingHours.map((x: any, j: number) => j === i ? { ...x, open: e.target.value } : x) })}
                              className="h-9 rounded-md border border-input bg-background px-2 text-sm" />
                            <span className="text-muted-foreground text-sm">—</span>
                            <input type="time" dir="ltr" value={w.close}
                              onChange={(e) => updateHs({ workingHours: hs.workingHours.map((x: any, j: number) => j === i ? { ...x, close: e.target.value } : x) })}
                              className="h-9 rounded-md border border-input bg-background px-2 text-sm" />
                          </>
                        )}
                      </div>
                    ))}
                  </div>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                    <Input label="مدة الكشف الافتراضية (دقيقة)" type="number" value={hs.defaultSlotDuration ?? 30} onChange={(e: any) => updateHs({ defaultSlotDuration: e.target.value })} />
                    <Input label="مهلة الحجز قبل الموعد (دقيقة)" type="number" value={hs.bookingLeadTimeMinutes ?? 60} onChange={(e: any) => updateHs({ bookingLeadTimeMinutes: e.target.value })} />
                    <Input label="نافذة الإلغاء (ساعة)" type="number" value={hs.cancellationWindowHours ?? 24} onChange={(e: any) => updateHs({ cancellationWindowHours: e.target.value })} />
                    <Input label="نافذة التعديل (ساعة)" type="number" value={hs.rescheduleWindowHours ?? 12} onChange={(e: any) => updateHs({ rescheduleWindowHours: e.target.value })} />
                  </div>
                  <Input label="العملة" dir="ltr" value={hs.currency || 'SAR'} onChange={(e: any) => updateHs({ currency: e.target.value })} />
                </CardContent>
              </Card>

              <Card>
                <CardHeader><CardTitle className="text-lg flex items-center gap-2"><Bell className="h-5 w-5 text-primary" /> الإشعارات</CardTitle></CardHeader>
                <CardContent className="space-y-2">
                  {([
                    ['telegramEnabled', 'إشعارات Telegram'],
                    ['emailEnabled', 'إشعارات البريد الإلكتروني'],
                    ['smsEnabled', 'رسائل SMS'],
                    ['reminder24h', 'تذكير قبل 24 ساعة'],
                    ['reminder2h', 'تذكير قبل ساعتين'],
                  ] as const).map(([key, label]) => (
                    <label key={key} className="flex items-center justify-between p-3 border rounded-lg cursor-pointer hover:bg-muted/40">
                      <span className="text-sm font-medium">{label}</span>
                      <input
                        type="checkbox"
                        checked={!!hs.notificationSettings?.[key]}
                        onChange={(e) => updateHs({ notificationSettings: { ...hs.notificationSettings, [key]: e.target.checked } })}
                        className="rounded"
                      />
                    </label>
                  ))}
                </CardContent>
              </Card>

              <Card>
                <CardHeader><CardTitle className="text-lg flex items-center gap-2"><Globe className="h-5 w-5 text-primary" /> المعلومات العامة (الصفحة الرئيسية)</CardTitle></CardHeader>
                <CardContent className="space-y-3">
                  <div>
                    <label className="block text-sm font-medium mb-1">عن المستشفى</label>
                    <textarea className="w-full rounded-lg border border-input bg-background p-3 text-sm min-h-[80px]" value={hs.publicInfo?.about || ''} onChange={(e) => updateHs({ publicInfo: { ...hs.publicInfo, about: e.target.value } })} />
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-1">رسالتنا</label>
                    <textarea className="w-full rounded-lg border border-input bg-background p-3 text-sm min-h-[60px]" value={hs.publicInfo?.mission || ''} onChange={(e) => updateHs({ publicInfo: { ...hs.publicInfo, mission: e.target.value } })} />
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-1">رؤيتنا</label>
                    <textarea className="w-full rounded-lg border border-input bg-background p-3 text-sm min-h-[60px]" value={hs.publicInfo?.vision || ''} onChange={(e) => updateHs({ publicInfo: { ...hs.publicInfo, vision: e.target.value } })} />
                  </div>
                  <Button onClick={handleSaveHospital} disabled={savingHospital}>
                    <Save className="h-4 w-4 ml-2" /> حفظ إعدادات المستشفى
                  </Button>
                </CardContent>
              </Card>
            </>
          ) : null
        )}

        {/* ===== Personal profile ===== */}
        <Card>
          <CardHeader><CardTitle className="text-lg">ملفي الشخصي</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center gap-4">
              <Avatar src={avatar} alt={name} fallback={name?.charAt(0) || '?'} size="lg" />
              <label className="cursor-pointer">
                <div className="flex items-center gap-2 text-sm text-primary hover:underline">
                  <Camera className="h-4 w-4" /> تغيير الصورة
                </div>
                <input type="file" accept="image/*" onChange={handleAvatarChange} className="hidden" />
              </label>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Input label="الاسم" value={name} onChange={(e: any) => setName(e.target.value)} />
              <Input label="البريد الإلكتروني" value={email} disabled className="opacity-60" />
            </div>
            <Input label="رقم الهاتف" value={phone} onChange={(e: any) => setPhone(e.target.value)} />
            <Button onClick={handleUpdateProfile} disabled={loading}>
              <Save className="h-4 w-4 ml-2" /> حفظ التغييرات
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-lg flex items-center gap-2"><Lock className="h-5 w-5" /> كلمة المرور</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <Input label="الحالية" type="password" value={currentPassword} onChange={(e: any) => setCurrentPassword(e.target.value)} />
              <Input label="الجديدة" type="password" value={newPassword} onChange={(e: any) => setNewPassword(e.target.value)} />
              <Input label="التأكيد" type="password" value={confirmPassword} onChange={(e: any) => setConfirmPassword(e.target.value)} />
            </div>
            <Button onClick={handleChangePassword} disabled={loading || !currentPassword || !newPassword}>
              <Lock className="h-4 w-4 ml-2" /> تغيير كلمة المرور
            </Button>
          </CardContent>
        </Card>

        {/* ===== Legacy WhatsApp reminders ===== */}
        <Card>
          <CardHeader>
            <CardTitle className="text-lg flex items-center gap-2">
              <MessageSquare className="h-5 w-5 text-green-500" /> إعدادات واتساب
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-muted-foreground">الرقم اللي هتتبعت منه رسايل التذكير للمرضى على واتساب</p>
            <div>
              <label className="block text-sm font-medium mb-1">رقم واتساب (مثال: 201095673814)</label>
              <Input value={whatsappNumber} onChange={(e: any) => setWhatsappNumber(e.target.value)} placeholder="201095673814" dir="ltr" />
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Input label="WhatsApp Business ID (اختياري)" dir="ltr" value={whatsappBusinessId} onChange={(e: any) => setWhatsappBusinessId(e.target.value)} />
              <Input label="WhatsApp Token (اختياري)" dir="ltr" type="password" value={whatsappToken} onChange={(e: any) => setWhatsappToken(e.target.value)} />
            </div>
            <Button onClick={handleSaveWhatsApp}>
              <Save className="h-4 w-4 ml-2" /> حفظ إعدادات واتساب
            </Button>
          </CardContent>
        </Card>
      </div>
    </DashboardLayout>
  );
}
