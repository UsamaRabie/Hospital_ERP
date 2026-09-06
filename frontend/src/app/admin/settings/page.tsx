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
import { Save, Camera, Lock, CheckCircle, AlertCircle, MessageSquare, Building2, Clock, Bell, Globe } from 'lucide-react';
import toast from 'react-hot-toast';

export const dynamic = 'force-dynamic';

const DAY_NAMES: { value: string; label: string }[] = [
  { value: 'saturday', label: 'Ø§Ù„Ø³Ø¨Øª' },
  { value: 'sunday', label: 'Ø§Ù„Ø£Ø­Ø¯' },
  { value: 'monday', label: 'Ø§Ù„Ø¥Ø«Ù†ÙŠÙ†' },
  { value: 'tuesday', label: 'Ø§Ù„Ø«Ù„Ø§Ø«Ø§Ø¡' },
  { value: 'wednesday', label: 'Ø§Ù„Ø£Ø±Ø¨Ø¹Ø§Ø¡' },
  { value: 'thursday', label: 'Ø§Ù„Ø®Ù…ÙŠØ³' },
  { value: 'friday', label: 'Ø§Ù„Ø¬Ù…Ø¹Ø©' },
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
      setMessage({ type: 'success', text: 'ØªÙ… ØªØ­Ø¯ÙŠØ« Ø§Ù„Ø¨ÙŠØ§Ù†Ø§Øª Ø¨Ù†Ø¬Ø§Ø­' });
      loadProfile();
    } catch (error: any) {
      setMessage({ type: 'error', text: error.response?.data?.message || 'Ø­Ø¯Ø« Ø®Ø·Ø£ Ø£Ø«Ù†Ø§Ø¡ Ø§Ù„ØªØ­Ø¯ÙŠØ«' });
    }
    setLoading(false);
  };

  const handleChangePassword = async () => {
    if (newPassword !== confirmPassword) {
      setMessage({ type: 'error', text: 'ÙƒÙ„Ù…Ø© Ø§Ù„Ù…Ø±ÙˆØ± Ø§Ù„Ø¬Ø¯ÙŠØ¯Ø© ØºÙŠØ± Ù…ØªØ·Ø§Ø¨Ù‚Ø© Ù…Ø¹ Ø§Ù„ØªØ£ÙƒÙŠØ¯' });
      return;
    }
    if (newPassword.length < 6) {
      setMessage({ type: 'error', text: 'ÙƒÙ„Ù…Ø© Ø§Ù„Ù…Ø±ÙˆØ± Ø§Ù„Ø¬Ø¯ÙŠØ¯Ø© ÙŠØ¬Ø¨ Ø£Ù† ØªÙƒÙˆÙ† 6 Ø£Ø­Ø±Ù Ø¹Ù„Ù‰ Ø§Ù„Ø£Ù‚Ù„' });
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
      setMessage({ type: 'success', text: 'ØªÙ… ØªØºÙŠÙŠØ± ÙƒÙ„Ù…Ø© Ø§Ù„Ù…Ø±ÙˆØ± Ø¨Ù†Ø¬Ø§Ø­' });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (error: any) {
      setMessage({ type: 'error', text: error.response?.data?.message || 'Ø­Ø¯Ø« Ø®Ø·Ø£ Ø£Ø«Ù†Ø§Ø¡ ØªØºÙŠÙŠØ± ÙƒÙ„Ù…Ø© Ø§Ù„Ù…Ø±ÙˆØ±' });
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
      toast.success('ØªÙ… Ø­ÙØ¸ Ø¥Ø¹Ø¯Ø§Ø¯Ø§Øª Ø§Ù„Ù…Ø³ØªØ´ÙÙ‰');
      loadHospitalSettings();
    } catch { /* handled */ }
    finally { setSavingHospital(false); }
  };

  const handleSaveWhatsApp = async () => {
    try {
      await adminApi.updateSettings({ whatsappNumber, whatsappBusinessId, whatsappToken });
      toast.success('ØªÙ… ØªØ­Ø¯ÙŠØ« Ø¥Ø¹Ø¯Ø§Ø¯Ø§Øª Ø§Ù„ÙˆØ§ØªØ³Ø§Ø¨ Ø¨Ù†Ø¬Ø§Ø­');
    } catch (e) { console.error(e); toast.error('Ø­Ø¯Ø« Ø®Ø·Ø£'); }
  };

  return (
    <DashboardLayout allowedRoles={['hospital_admin']}>
      <div className="space-y-6 max-w-3xl">
        <h1 className="text-2xl font-bold">Ø§Ù„Ø¥Ø¹Ø¯Ø§Ø¯Ø§Øª</h1>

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
                <CardHeader><CardTitle className="text-lg flex items-center gap-2"><Building2 className="h-5 w-5 text-primary" /> Ù‡ÙˆÙŠØ© Ø§Ù„Ù…Ø³ØªØ´ÙÙ‰</CardTitle></CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid grid-cols-2 gap-4">
                    <Input label="Ø§Ø³Ù… Ø§Ù„Ù…Ø³ØªØ´ÙÙ‰ (Ø¹Ø±Ø¨ÙŠ)" value={hs.name || ''} onChange={(e: any) => updateHs({ name: e.target.value })} />
                    <Input label="Ø§Ù„Ø§Ø³Ù… Ø¨Ø§Ù„Ø¥Ù†Ø¬Ù„ÙŠØ²ÙŠØ©" dir="ltr" value={hs.nameEn || ''} onChange={(e: any) => updateHs({ nameEn: e.target.value })} />
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <Input label="Ø§Ù„Ù‡Ø§ØªÙ Ø§Ù„Ø±Ø¦ÙŠØ³ÙŠ" dir="ltr" value={hs.phone || ''} onChange={(e: any) => updateHs({ phone: e.target.value })} />
                    <Input label="Ù‡Ø§ØªÙ Ø¥Ø¶Ø§ÙÙŠ" dir="ltr" value={hs.phoneSecondary || ''} onChange={(e: any) => updateHs({ phoneSecondary: e.target.value })} />
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <Input label="Ø§Ù„Ø¨Ø±ÙŠØ¯ Ø§Ù„Ø¥Ù„ÙƒØªØ±ÙˆÙ†ÙŠ" type="email" dir="ltr" value={hs.email || ''} onChange={(e: any) => updateHs({ email: e.target.value })} />
                    <Input label="Ø§Ù„Ù…ÙˆÙ‚Ø¹ Ø§Ù„Ø¥Ù„ÙƒØªØ±ÙˆÙ†ÙŠ" dir="ltr" value={hs.website || ''} onChange={(e: any) => updateHs({ website: e.target.value })} />
                  </div>
                  <Input label="Ø§Ù„Ø¹Ù†ÙˆØ§Ù†" value={hs.address || ''} onChange={(e: any) => updateHs({ address: e.target.value })} />
                  <div className="grid grid-cols-3 gap-4">
                    <Input label="Ø§Ù„Ù…Ø¯ÙŠÙ†Ø©" value={hs.city || ''} onChange={(e: any) => updateHs({ city: e.target.value })} />
                    <Input label="Ø§Ù„Ø¯ÙˆÙ„Ø©" value={hs.country || ''} onChange={(e: any) => updateHs({ country: e.target.value })} />
                    <Input label="Ø§Ù„Ø±Ù‚Ù… Ø§Ù„Ø¶Ø±ÙŠØ¨ÙŠ" dir="ltr" value={hs.taxNumber || ''} onChange={(e: any) => updateHs({ taxNumber: e.target.value })} />
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader><CardTitle className="text-lg flex items-center gap-2"><Clock className="h-5 w-5 text-primary" /> Ø³Ø§Ø¹Ø§Øª Ø§Ù„Ø¹Ù…Ù„ ÙˆØ³ÙŠØ§Ø³Ø§Øª Ø§Ù„Ø­Ø¬Ø²</CardTitle></CardHeader>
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
                            <span className="text-muted-foreground text-sm">â€”</span>
                            <input type="time" dir="ltr" value={w.close}
                              onChange={(e) => updateHs({ workingHours: hs.workingHours.map((x: any, j: number) => j === i ? { ...x, close: e.target.value } : x) })}
                              className="h-9 rounded-md border border-input bg-background px-2 text-sm" />
                          </>
                        )}
                      </div>
                    ))}
                  </div>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                    <Input label="Ù…Ø¯Ø© Ø§Ù„ÙƒØ´Ù Ø§Ù„Ø§ÙØªØ±Ø§Ø¶ÙŠØ© (Ø¯Ù‚ÙŠÙ‚Ø©)" type="number" value={hs.defaultSlotDuration ?? 30} onChange={(e: any) => updateHs({ defaultSlotDuration: e.target.value })} />
                    <Input label="Ù…Ù‡Ù„Ø© Ø§Ù„Ø­Ø¬Ø² Ù‚Ø¨Ù„ Ø§Ù„Ù…ÙˆØ¹Ø¯ (Ø¯Ù‚ÙŠÙ‚Ø©)" type="number" value={hs.bookingLeadTimeMinutes ?? 60} onChange={(e: any) => updateHs({ bookingLeadTimeMinutes: e.target.value })} />
                    <Input label="Ù†Ø§ÙØ°Ø© Ø§Ù„Ø¥Ù„ØºØ§Ø¡ (Ø³Ø§Ø¹Ø©)" type="number" value={hs.cancellationWindowHours ?? 24} onChange={(e: any) => updateHs({ cancellationWindowHours: e.target.value })} />
                    <Input label="Ù†Ø§ÙØ°Ø© Ø§Ù„ØªØ¹Ø¯ÙŠÙ„ (Ø³Ø§Ø¹Ø©)" type="number" value={hs.rescheduleWindowHours ?? 12} onChange={(e: any) => updateHs({ rescheduleWindowHours: e.target.value })} />
                  </div>
                  <Input label="Ø§Ù„Ø¹Ù…Ù„Ø©" dir="ltr" value={hs.currency || 'SAR'} onChange={(e: any) => updateHs({ currency: e.target.value })} />
                </CardContent>
              </Card>

              <Card>
                <CardHeader><CardTitle className="text-lg flex items-center gap-2"><Bell className="h-5 w-5 text-primary" /> Ø§Ù„Ø¥Ø´Ø¹Ø§Ø±Ø§Øª</CardTitle></CardHeader>
                <CardContent className="space-y-2">
                  {([
                    ['telegramEnabled', 'Ø¥Ø´Ø¹Ø§Ø±Ø§Øª Telegram'],
                    ['emailEnabled', 'Ø¥Ø´Ø¹Ø§Ø±Ø§Øª Ø§Ù„Ø¨Ø±ÙŠØ¯ Ø§Ù„Ø¥Ù„ÙƒØªØ±ÙˆÙ†ÙŠ'],
                    ['smsEnabled', 'Ø±Ø³Ø§Ø¦Ù„ SMS'],
                    ['reminder24h', 'ØªØ°ÙƒÙŠØ± Ù‚Ø¨Ù„ 24 Ø³Ø§Ø¹Ø©'],
                    ['reminder2h', 'ØªØ°ÙƒÙŠØ± Ù‚Ø¨Ù„ Ø³Ø§Ø¹ØªÙŠÙ†'],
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
                <CardHeader><CardTitle className="text-lg flex items-center gap-2"><Globe className="h-5 w-5 text-primary" /> Ø§Ù„Ù…Ø¹Ù„ÙˆÙ…Ø§Øª Ø§Ù„Ø¹Ø§Ù…Ø© (Ø§Ù„ØµÙØ­Ø© Ø§Ù„Ø±Ø¦ÙŠØ³ÙŠØ©)</CardTitle></CardHeader>
                <CardContent className="space-y-3">
                  <div>
                    <label className="block text-sm font-medium mb-1">Ø¹Ù† Ø§Ù„Ù…Ø³ØªØ´ÙÙ‰</label>
                    <textarea className="w-full rounded-lg border border-input bg-background p-3 text-sm min-h-[80px]" value={hs.publicInfo?.about || ''} onChange={(e) => updateHs({ publicInfo: { ...hs.publicInfo, about: e.target.value } })} />
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-1">Ø±Ø³Ø§Ù„ØªÙ†Ø§</label>
                    <textarea className="w-full rounded-lg border border-input bg-background p-3 text-sm min-h-[60px]" value={hs.publicInfo?.mission || ''} onChange={(e) => updateHs({ publicInfo: { ...hs.publicInfo, mission: e.target.value } })} />
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-1">Ø±Ø¤ÙŠØªÙ†Ø§</label>
                    <textarea className="w-full rounded-lg border border-input bg-background p-3 text-sm min-h-[60px]" value={hs.publicInfo?.vision || ''} onChange={(e) => updateHs({ publicInfo: { ...hs.publicInfo, vision: e.target.value } })} />
                  </div>
                  <Button onClick={handleSaveHospital} disabled={savingHospital}>
                    <Save className="h-4 w-4 ml-2" /> Ø­ÙØ¸ Ø¥Ø¹Ø¯Ø§Ø¯Ø§Øª Ø§Ù„Ù…Ø³ØªØ´ÙÙ‰
                  </Button>
                </CardContent>
              </Card>
            </>
          ) : null
        )}

        {/* ===== Personal profile ===== */}
        <Card>
          <CardHeader><CardTitle className="text-lg">Ù…Ù„ÙÙŠ Ø§Ù„Ø´Ø®ØµÙŠ</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center gap-4">
              <Avatar src={avatar} alt={name} fallback={name?.charAt(0) || '?'} size="lg" />
              <label className="cursor-pointer">
                <div className="flex items-center gap-2 text-sm text-primary hover:underline">
                  <Camera className="h-4 w-4" /> ØªØºÙŠÙŠØ± Ø§Ù„ØµÙˆØ±Ø©
                </div>
                <input type="file" accept="image/*" onChange={handleAvatarChange} className="hidden" />
              </label>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Input label="Ø§Ù„Ø§Ø³Ù…" value={name} onChange={(e: any) => setName(e.target.value)} />
              <Input label="Ø§Ù„Ø¨Ø±ÙŠØ¯ Ø§Ù„Ø¥Ù„ÙƒØªØ±ÙˆÙ†ÙŠ" value={email} disabled className="opacity-60" />
            </div>
            <Input label="Ø±Ù‚Ù… Ø§Ù„Ù‡Ø§ØªÙ" value={phone} onChange={(e: any) => setPhone(e.target.value)} />
            <Button onClick={handleUpdateProfile} disabled={loading}>
              <Save className="h-4 w-4 ml-2" /> Ø­ÙØ¸ Ø§Ù„ØªØºÙŠÙŠØ±Ø§Øª
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-lg flex items-center gap-2"><Lock className="h-5 w-5" /> ÙƒÙ„Ù…Ø© Ø§Ù„Ù…Ø±ÙˆØ±</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <Input label="Ø§Ù„Ø­Ø§Ù„ÙŠØ©" type="password" value={currentPassword} onChange={(e: any) => setCurrentPassword(e.target.value)} />
              <Input label="Ø§Ù„Ø¬Ø¯ÙŠØ¯Ø©" type="password" value={newPassword} onChange={(e: any) => setNewPassword(e.target.value)} />
              <Input label="Ø§Ù„ØªØ£ÙƒÙŠØ¯" type="password" value={confirmPassword} onChange={(e: any) => setConfirmPassword(e.target.value)} />
            </div>
            <Button onClick={handleChangePassword} disabled={loading || !currentPassword || !newPassword}>
              <Lock className="h-4 w-4 ml-2" /> ØªØºÙŠÙŠØ± ÙƒÙ„Ù…Ø© Ø§Ù„Ù…Ø±ÙˆØ±
            </Button>
          </CardContent>
        </Card>

        {/* ===== Legacy WhatsApp reminders ===== */}
        <Card>
          <CardHeader>
            <CardTitle className="text-lg flex items-center gap-2">
              <MessageSquare className="h-5 w-5 text-green-500" /> Ø¥Ø¹Ø¯Ø§Ø¯Ø§Øª ÙˆØ§ØªØ³Ø§Ø¨
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-muted-foreground">Ø§Ù„Ø±Ù‚Ù… Ø§Ù„Ù„ÙŠ Ù‡ØªØªØ¨Ø¹Øª Ù…Ù†Ù‡ Ø±Ø³Ø§ÙŠÙ„ Ø§Ù„ØªØ°ÙƒÙŠØ± Ù„Ù„Ù…Ø±Ø¶Ù‰ Ø¹Ù„Ù‰ ÙˆØ§ØªØ³Ø§Ø¨</p>
            <div>
              <label className="block text-sm font-medium mb-1">Ø±Ù‚Ù… ÙˆØ§ØªØ³Ø§Ø¨ (Ù…Ø«Ø§Ù„: 201095673814)</label>
              <Input value={whatsappNumber} onChange={(e: any) => setWhatsappNumber(e.target.value)} placeholder="201095673814" dir="ltr" />
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Input label="WhatsApp Business ID (Ø§Ø®ØªÙŠØ§Ø±ÙŠ)" dir="ltr" value={whatsappBusinessId} onChange={(e: any) => setWhatsappBusinessId(e.target.value)} />
              <Input label="WhatsApp Token (Ø§Ø®ØªÙŠØ§Ø±ÙŠ)" dir="ltr" type="password" value={whatsappToken} onChange={(e: any) => setWhatsappToken(e.target.value)} />
            </div>
            <Button onClick={handleSaveWhatsApp}>
              <Save className="h-4 w-4 ml-2" /> Ø­ÙØ¸ Ø¥Ø¹Ø¯Ø§Ø¯Ø§Øª ÙˆØ§ØªØ³Ø§Ø¨
            </Button>
          </CardContent>
        </Card>
      </div>
    </DashboardLayout>
  );
}
