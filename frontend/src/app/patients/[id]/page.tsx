'use client';

import { useState, useEffect } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import { DashboardLayout } from '@/components/shared/DashboardLayout';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/modal';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { patientApi, appointmentApi } from '@/lib/api';
import { formatArabicDate, formatTime12h, formatPrice, translateRelation } from '@/lib/utils';
import { FileText, Beaker, Activity, Stethoscope, Calendar, Clock, Eye, Lock, ArrowRight } from 'lucide-react';
import Link from 'next/link';
import toast from 'react-hot-toast';

export const dynamic = 'force-dynamic';

export default function PatientHistoryPage() {
  const params = useParams();
  const searchParams = useSearchParams();
  const [patient, setPatient] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [showTreatment, setShowTreatment] = useState<string | false>(false);
  const [treatment, setTreatment] = useState('');
  const [treatmentLoading, setTreatmentLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<'history' | 'lab' | 'chronic' | 'treatment'>('history');
  const [loadError, setLoadError] = useState<{ status?: number; message: string } | null>(null);
  const [previewLab, setPreviewLab] = useState<any>(null);

  function getEmbedUrl(file: { url: string; type: string }): { type: string; url: string } {
    const ext = file.url.split('.').pop()?.toLowerCase();
    const isImage = file.type === 'image' || ['jpg', 'jpeg', 'png', 'webp', 'gif'].includes(ext || '');
    const isPdf = file.type === 'pdf' || ext === 'pdf';
    if (file.type === 'drive') {
      const patterns = [/\/d\/([a-zA-Z0-9_-]+)/, /id=([a-zA-Z0-9_-]+)/];
      for (const p of patterns) { const m = file.url.match(p); if (m) return { type: 'drive', url: `https://drive.google.com/file/d/${m[1]}/preview` }; }
      return { type: 'none', url: file.url };
    }
    if (isImage) return { type: 'image', url: file.url };
    if (isPdf) return { type: 'pdf', url: `https://docs.google.com/viewer?url=${encodeURIComponent(file.url)}&embedded=true` };
    const isDoc = file.type === 'doc' || ['doc', 'docx'].includes(ext || '');
    const isSheet = file.type === 'sheet' || ['xls', 'xlsx'].includes(ext || '');
    if (isDoc || isSheet) return { type: 'doc', url: `https://docs.google.com/viewer?url=${encodeURIComponent(file.url)}&embedded=true` };
    return { type: 'none', url: file.url };
  }

  useEffect(() => {
    if (params.id) {
      const memberId = searchParams.get('member');
      const queryParams = memberId ? { member: memberId } : undefined;
      patientApi.getPatientFullHistory(params.id as string, queryParams)
        .then((res) => setPatient(res.data.patient))
        .catch((e: any) => {
          const status = e?.response?.status;
          const message = e?.response?.data?.message || 'تعذر تحميل الملف الطبي';
          setLoadError({ status, message });
        })
        .finally(() => setLoading(false));
    }
  }, [params.id]);

  const handleSendTreatment = async () => {
    if (!treatment.trim()) { toast.error('اكتب العلاج أولاً'); return; }
    if (!showTreatment) { toast.error('لا يوجد موعد محدد'); return; }
    setTreatmentLoading(true);
    try {
      await appointmentApi.addTreatment(showTreatment, { treatment });
      toast.success('تم إرسال العلاج');
      setShowTreatment(false);
      setTreatment('');
    } catch (e: any) {
      toast.error(e?.response?.data?.message || 'حدث خطأ');
    }
    finally { setTreatmentLoading(false); }
  };

  if (loading) return <DashboardLayout allowedRoles={['doctor']}><Skeleton className="h-96 w-full rounded-2xl" /></DashboardLayout>;
  if (!patient) {
    const noAccess = loadError?.status === 403 || loadError?.status === 404;
    return (
      <DashboardLayout allowedRoles={['doctor']}>
        <Card className="mx-auto max-w-xl">
          <CardContent className="py-12 text-center space-y-3">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-muted">
              <Lock className="h-6 w-6 text-muted-foreground" />
            </div>
            <h2 className="text-lg font-semibold">
              {noAccess ? 'لا يمكن عرض هذا الملف الطبي' : 'تعذر تحميل الملف الطبي'}
            </h2>
            <p className="text-sm text-muted-foreground">
              {noAccess
                ? 'الملف الكامل للمريض يظهر للأطباء الذين بينهم وبينه موعد أو زيارة. هذا المريض ليس من مرضاك، لذلك لا يُسمح بعرض تاريخه المرضي.'
                : loadError?.message || 'حدث خطأ أثناء تحميل الملف، جرّب مرة أخرى.'}
            </p>
            <Link href="/doctor/visits" className="inline-flex items-center gap-2 text-sm text-primary hover:underline">
              <ArrowRight className="h-4 w-4" />
              العودة إلى زياراتي
            </Link>
          </CardContent>
        </Card>
      </DashboardLayout>
    );
  }

  const user = patient.user || {};
  const tabs = [
    { key: 'history', label: 'التاريخ المرضي', icon: FileText },
    { key: 'lab', label: 'التحاليل', icon: Beaker },
    { key: 'chronic', label: 'أمراض مزمنة', icon: Activity },
    { key: 'treatment', label: 'العلاجات', icon: Stethoscope },
  ];

  return (
    <DashboardLayout allowedRoles={['doctor']}>
      <div className="space-y-6">
        <Card>
          <CardContent className="p-6">
            <div className="flex items-center gap-4">
              {patient.isFamilyMember ? (
                <Avatar src="" alt={patient.familyMemberName} fallback={(patient.familyMemberName || 'ف')[0]} size="lg" />
              ) : (
                <Avatar src={user.avatar} alt={user.name} fallback={(user.name || 'م')[0]} size="lg" />
              )}
              <div>
                {patient.isFamilyMember ? (
                  <>
                    <h1 className="text-2xl font-bold">{patient.familyMemberName}</h1>
                    <p className="text-sm text-primary">{translateRelation(patient.familyMemberRelation)}</p>
                    <p className="text-xs text-muted-foreground mt-1">المريض الأساسي: {user.name}</p>
                    <div className="flex gap-3 mt-1 text-sm">
                      {patient.dateOfBirth && <span>تاريخ الميلاد: {formatArabicDate(patient.dateOfBirth)}</span>}
                      {patient.bloodGroup && <Badge variant="outline">{patient.bloodGroup}</Badge>}
                    </div>
                  </>
                ) : (
                  <>
                    <h1 className="text-2xl font-bold">{user.name}</h1>
                    <p className="text-sm text-muted-foreground">{user.email} {user.phone ? `| ${user.phone}` : ''}</p>
                    <div className="flex gap-3 mt-1 text-sm">
                      {patient.dateOfBirth && <span>تاريخ الميلاد: {formatArabicDate(patient.dateOfBirth)}</span>}
                      {patient.bloodGroup && <Badge variant="outline">{patient.bloodGroup}</Badge>}
                    </div>
                  </>
                )}
              </div>
            </div>
          </CardContent>
        </Card>

        <div className="flex gap-2 border-b pb-2 overflow-x-auto">
          {tabs.map((t) => (
            <button key={t.key} onClick={() => setActiveTab(t.key as any)} className={`flex items-center gap-2 px-4 py-2 rounded-t-lg text-sm font-medium transition-colors whitespace-nowrap ${activeTab === t.key ? 'bg-primary text-white' : 'hover:bg-muted'}`}>
              <t.icon className="h-4 w-4" />{t.label}
            </button>
          ))}
        </div>

        {activeTab === 'history' && (
          <div className="space-y-3">
            {patient.medicalHistory?.length === 0 ? (
              <Card><CardContent className="py-12 text-center text-muted-foreground">لا توجد سجلات</CardContent></Card>
            ) : (
              patient.medicalHistory?.map((h: any, i: number) => (
                <Card key={i}><CardContent className="p-4">
                  <div className="flex items-start gap-3">
                    <FileText className="h-5 w-5 text-primary mt-0.5" />
                    <div>
                      <p className="font-medium">{h.diagnosis}</p>
                      <p className="text-sm text-muted-foreground">{h.prescription}</p>
                      <p className="text-xs text-muted-foreground mt-1">{formatArabicDate(h.date)}</p>
                    </div>
                  </div>
                </CardContent></Card>
              ))
            )}
          </div>
        )}

        {activeTab === 'lab' && (
          <div className="space-y-3">
            {patient.labResults?.length === 0 ? (
              <Card><CardContent className="py-12 text-center text-muted-foreground">لا توجد تحاليل</CardContent></Card>
            ) : (
              patient.labResults?.map((l: any, i: number) => {
                const viewer = l.file?.url ? getEmbedUrl(l.file) : null;
                const canPreview = viewer && viewer.type !== 'none';
                return (
                  <Card key={i}><CardContent className="p-4">
                    <div className="flex items-start gap-3">
                      <Beaker className="h-5 w-5 text-primary mt-0.5" />
                      <div className="flex-1">
                        <div className="flex items-center justify-between">
                          <p className="font-medium">{l.name}</p>
                          <p className="text-xs text-muted-foreground">{formatArabicDate(l.date)}</p>
                        </div>
                        {l.notes && <p className="text-sm text-muted-foreground">{l.notes}</p>}
                        {l.file?.url && canPreview && (
                          <button onClick={() => setPreviewLab(l)} className="text-xs text-primary hover:underline mt-1 inline-flex items-center gap-1">
                            <Eye className="h-3 w-3" />عرض التحليل
                          </button>
                        )}
                        {l.file?.url && !canPreview && (
                          <a href={l.file.url} target="_blank" rel="noopener noreferrer" className="text-xs text-primary hover:underline mt-1 inline-flex items-center gap-1">
                            <Eye className="h-3 w-3" />فتح الرابط
                          </a>
                        )}
                      </div>
                    </div>
                  </CardContent></Card>
                );
              })
            )}
          </div>
        )}

        {activeTab === 'chronic' && (
          <div className="space-y-3">
            {patient.chronicDiseases?.length === 0 ? (
              <Card><CardContent className="py-12 text-center text-muted-foreground">لا توجد أمراض مزمنة</CardContent></Card>
            ) : (
              patient.chronicDiseases?.map((d: any, i: number) => (
                <Card key={i}><CardContent className="p-4">
                  <div className="flex items-start gap-3">
                    <Activity className="h-5 w-5 text-primary mt-0.5" />
                    <div>
                      <p className="font-medium">{d.name}</p>
                      <p className="text-sm text-muted-foreground">{d.notes}</p>
                      <p className="text-xs text-muted-foreground">تاريخ التشخيص: {formatArabicDate(d.diagnosedDate)}</p>
                    </div>
                  </div>
                </CardContent></Card>
              ))
            )}
          </div>
        )}

        {activeTab === 'treatment' && (
          <div className="space-y-3">
            <div className="flex justify-end">
              <Button onClick={() => setShowTreatment(patient.latestAppointmentId)}><Stethoscope className="h-4 w-4 ml-2" />كتابة علاج</Button>
            </div>
            {patient.treatments?.length === 0 ? (
              <Card><CardContent className="py-12 text-center text-muted-foreground">لا توجد علاجات مسجلة</CardContent></Card>
            ) : (
              patient.treatments?.map((t: any, i: number) => (
                <Card key={i}><CardContent className="p-4">
                  <div className="flex items-start gap-3">
                    <Stethoscope className="h-5 w-5 text-primary mt-0.5" />
                    <div className="flex-1">
                      <p className="font-medium whitespace-pre-wrap">{t.treatment}</p>
                      <p className="text-xs text-muted-foreground mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                        {t.doctor?.user?.name && <><span>د. {t.doctor.user.name}</span><span>|</span></>}
                        {t.familyMemberName && <span className="text-primary">{t.familyMemberName}</span>}
                        <Calendar className="h-3 w-3" />{formatArabicDate(t.date)}
                        <Clock className="h-3 w-3" />{formatTime12h(t.startTime)}
                      </p>
                    </div>
                  </div>
                </CardContent></Card>
              ))
            )}
          </div>
        )}

        <Modal isOpen={!!previewLab} onClose={() => setPreviewLab(null)} title={previewLab?.name || ''} size="xl">
          {previewLab?.file && (() => {
            const viewer = getEmbedUrl(previewLab.file);
            if (viewer.type === 'image') return <img src={viewer.url} alt={previewLab.name} className="max-w-full h-auto rounded-lg mx-auto" />;
            if (viewer.type === 'pdf') return (
              <div className="w-full h-[80vh]">
                <iframe src={viewer.url} className="w-full h-full rounded-lg" title={previewLab.name} />
                <div className="mt-2 flex justify-center gap-3">
                  <a href={previewLab.file.url} target="_blank" rel="noopener noreferrer" className="text-sm text-primary hover:underline">فتح PDF مباشر</a>
                  <a href={viewer.url} target="_blank" rel="noopener noreferrer" className="text-sm text-muted-foreground hover:underline">عرض عبر Google</a>
                </div>
              </div>
            );
            if (viewer.type === 'drive' || viewer.type === 'doc') return <iframe src={viewer.url} className="w-full h-[70vh] rounded-lg" title={previewLab.name} />;
            return (
              <div className="text-center py-12">
                <p className="text-muted-foreground mb-4">لا يمكن عرض هذا النوع من الملفات داخل الموقع</p>
                <a href={previewLab.file.url} target="_blank" rel="noopener noreferrer"><Button>تحميل الملف</Button></a>
              </div>
            );
          })()}
        </Modal>

        <Modal isOpen={!!showTreatment} onClose={() => setShowTreatment(false)} title="كتابة علاج للمريض" size="lg">
          <div className="space-y-4">
            <div><label className="block text-sm font-medium mb-1.5">العلاج / الوصفة الطبية</label>
              <textarea className="w-full rounded-lg border border-input bg-background p-3 text-sm rtl-input min-h-[200px]" placeholder="اكتب العلاج والأدوية والجرعات..." value={treatment} onChange={(e) => setTreatment(e.target.value)} />
            </div>
            <div className="flex gap-3">
              <Button variant="outline" className="flex-1" onClick={() => setShowTreatment(false)}>إلغاء</Button>
              <Button className="flex-1" onClick={handleSendTreatment} loading={treatmentLoading}>إرسال العلاج</Button>
            </div>
          </div>
        </Modal>
      </div>
    </DashboardLayout>
  );
}
