'use client';

import { useState, useEffect } from 'react';
import { DashboardLayout } from '@/components/shared/DashboardLayout';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Modal } from '@/components/ui/modal';
import { patientApi, visitApi } from '@/lib/api';
import { Plus, FileText, Beaker, Activity, Trash2, Upload, Link as LinkIcon, File, X, Eye, Download, ImageIcon, FileSpreadsheet, Stethoscope, Calendar } from 'lucide-react';
import { formatArabicDate } from '@/lib/utils';
import toast from 'react-hot-toast';

type Tab = 'history' | 'lab' | 'chronic' | 'treatment' | 'visits';

export const dynamic = 'force-dynamic';

function getDriveFileId(url: string): string | null {
  const patterns = [
    /\/d\/([a-zA-Z0-9_-]+)/,
    /id=([a-zA-Z0-9_-]+)/,
    /drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/,
  ];
  for (const p of patterns) {
    const m = url.match(p);
    if (m) return m[1];
  }
  return null;
}

function getEmbedUrl(file: { url: string; type: string }): { type: 'image' | 'pdf' | 'drive' | 'doc' | 'none'; url: string } {
  const ext = file.url.split('.').pop()?.toLowerCase();
  const isImage = file.type === 'image' || ['jpg', 'jpeg', 'png', 'webp', 'gif'].includes(ext || '');
  const isPdf = file.type === 'pdf' || ext === 'pdf';
  const isDoc = file.type === 'doc' || ['doc', 'docx'].includes(ext || '');
  const isSheet = file.type === 'sheet' || ['xls', 'xlsx'].includes(ext || '');

  if (file.type === 'drive') {
    const id = getDriveFileId(file.url);
    if (id) return { type: 'drive', url: `https://drive.google.com/file/d/${id}/preview` };
    return { type: 'none', url: file.url };
  }

  if (isImage) return { type: 'image', url: file.url };

  if (isPdf) {
    return { type: 'pdf', url: `https://docs.google.com/viewer?url=${encodeURIComponent(file.url)}&embedded=true` };
  }

  if (isDoc) {
    return { type: 'doc', url: `https://docs.google.com/viewer?url=${encodeURIComponent(file.url)}&embedded=true` };
  }

  if (isSheet) {
    return { type: 'doc', url: `https://docs.google.com/viewer?url=${encodeURIComponent(file.url)}&embedded=true` };
  }

  return { type: 'none', url: file.url };
}

function getFileIcon(type: string) {
  if (type === 'image') return ImageIcon;
  if (type === 'pdf') return FileText;
  if (type === 'drive') return LinkIcon;
  return File;
}

export default function MedicalPage() {
  const [tab, setTab] = useState<Tab>('lab');
  const [members, setMembers] = useState<any[]>([]);
  const [selectedMember, setSelectedMember] = useState<string>('');
  const [history, setHistory] = useState<any[]>([]);
  const [labResults, setLabResults] = useState<any[]>([]);
  const [chronic, setChronic] = useState<any[]>([]);
  const [treatments, setTreatments] = useState<any[]>([]);
  const [showAddHistory, setShowAddHistory] = useState(false);
  const [showAddLab, setShowAddLab] = useState(false);
  const [showAddChronic, setShowAddChronic] = useState(false);
  const [previewLab, setPreviewLab] = useState<any>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<{ id: string; name: string } | null>(null);
  const [historyForm, setHistoryForm] = useState({ diagnosis: '', prescription: '' });
  const [labForm, setLabForm] = useState({ name: '', notes: '' });
  const [labFile, setLabFile] = useState<File | null>(null);
  const [labFileUrl, setLabFileUrl] = useState('');
  const [labFileType, setLabFileType] = useState<'file' | 'drive' | 'url'>('file');
  const [labUploading, setLabUploading] = useState(false);
  const [uploadedFile, setUploadedFile] = useState<{ url: string; name: string; type: string } | null>(null);
  const [chronicForm, setChronicForm] = useState({ name: '', diagnosedDate: '', notes: '', reminderInterval: '' });
  const [myVisits, setMyVisits] = useState<any[]>([]);
  const [visitsLoading, setVisitsLoading] = useState(false);

  const loadVisits = () => {
    setVisitsLoading(true);
    visitApi.getMyVisits()
      .then((r) => setMyVisits(r.data.visits || []))
      .catch(() => {})
      .finally(() => setVisitsLoading(false));
  };

  useEffect(() => {
    patientApi.getFamilyMembers().then((r) => setMembers(r.data.familyMembers || [])).catch(() => {});
    loadData();
  }, []);

  const loadData = async () => {
    try {
      const params = selectedMember ? `?member=${selectedMember}` : '';
      const [h, l, c, t] = await Promise.all([
        patientApi.getMedicalHistory(params),
        patientApi.getLabResults(params),
        patientApi.getChronicDiseases(params),
        patientApi.getMyTreatments(params),
      ]);
      setHistory(h.data.medicalHistory || []);
      setLabResults(l.data.labResults || []);
      setChronic(c.data.chronicDiseases || []);
      setTreatments(t.data.treatments || []);
    } catch (e) { console.error(e); }
  };

  useEffect(() => { loadData(); }, [selectedMember]);
  useEffect(() => { if (tab === 'visits' && myVisits.length === 0) loadVisits(); }, [tab]);

  const addHistory = async () => {
    if (!historyForm.diagnosis) { toast.error('التشخيص مطلوب'); return; }
    try {
      await patientApi.addMedicalHistory({ ...historyForm, memberIndex: selectedMember || undefined });
      setShowAddHistory(false);
      setHistoryForm({ diagnosis: '', prescription: '' });
      loadData();
      toast.success('تمت الإضافة');
    } catch (e) { toast.error('حدث خطأ'); }
  };

  const handleLabFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setLabFile(file);
      setUploadedFile(null);
      setLabFileUrl('');
    }
  };

  const uploadCurrentFile = async () => {
    if (!labFile) return;
    setLabUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', labFile);
      const res = await patientApi.uploadLabFile(fd);
      setUploadedFile(res.data.file);
      toast.success('تم رفع الملف');
    } catch (e) {
      toast.error('فشل رفع الملف');
    } finally {
      setLabUploading(false);
    }
  };

  const resetLabForm = () => {
    setLabForm({ name: '', notes: '' });
    setLabFile(null);
    setLabFileUrl('');
    setLabFileType('file');
    setUploadedFile(null);
  };

  const addLab = async () => {
    if (!labForm.name) { toast.error('اسم التحليل مطلوب'); return; }

    let file: { url: string; name: string; type: string } | null = null;

    if (labFileType === 'file' && uploadedFile) {
      file = uploadedFile;
    } else if (labFileType === 'drive' && labFileUrl) {
      const id = getDriveFileId(labFileUrl);
      if (!id) { toast.error('رابط Google Drive غير صحيح'); return; }
      file = { url: labFileUrl, name: labForm.name, type: 'drive' };
    } else if (labFileType === 'url' && labFileUrl) {
      file = { url: labFileUrl, name: labForm.name, type: 'url' };
    } else {
      toast.error('يرجى اختيار ملف أو إضافة رابط');
      return;
    }

    try {
      await patientApi.addLabResult({
        name: labForm.name,
        file,
        notes: labForm.notes,
        memberIndex: selectedMember || undefined,
        fileType: file.type,
      });
      setShowAddLab(false);
      resetLabForm();
      loadData();
      toast.success('تمت الإضافة');
    } catch (e) { toast.error('حدث خطأ'); }
  };

  const deleteLab = async (id: string) => {
    try {
      const params = selectedMember ? `?member=${selectedMember}` : '';
      await patientApi.deleteLabResult(id, params);
      loadData();
      toast.success('تم الحذف');
    } catch (e) { toast.error('حدث خطأ'); }
  };

  const addChronic = async () => {
    if (!chronicForm.name) { toast.error('اسم المرض مطلوب'); return; }
    try {
      await patientApi.addChronicDisease({ ...chronicForm, memberIndex: selectedMember || undefined });
      setShowAddChronic(false);
      setChronicForm({ name: '', diagnosedDate: '', notes: '', reminderInterval: '' });
      loadData();
      toast.success('تمت الإضافة');
    } catch (e) { toast.error('حدث خطأ'); }
  };

  const tabs: { key: Tab; label: string; icon: any }[] = [
    { key: 'history', label: 'التاريخ المرضي', icon: FileText },
    { key: 'lab', label: 'نتائج التحاليل', icon: Beaker },
    { key: 'chronic', label: 'الأمراض المزمنة', icon: Activity },
    { key: 'treatment', label: 'العلاجات', icon: Stethoscope },
    { key: 'visits', label: 'زياراتي', icon: Calendar },
  ];

  return (
    <DashboardLayout allowedRoles={['patient']}>
      <div className="space-y-6">
        <div className="flex items-center justify-between flex-wrap gap-4">
          <div><h1 className="text-3xl font-bold">ملفي الطبي</h1><p className="text-muted-foreground mt-1">متابعة تاريخك الصحي ونتائج التحاليل</p></div>
          <div className="flex items-center gap-2">
            <select value={selectedMember} onChange={(e) => setSelectedMember(e.target.value)} className="border rounded-lg px-3 py-2 text-sm bg-background">
              <option value="">بياناتي الشخصية</option>
              {members.map((m: any, i: number) => <option key={m._id} value={i}>{m.name}</option>)}
            </select>
          </div>
        </div>

        <div className="flex gap-2 border-b pb-2">
          {tabs.map((t) => (
            <button key={t.key} onClick={() => setTab(t.key)} className={`flex items-center gap-2 px-4 py-2 rounded-t-lg text-sm font-medium transition-colors ${tab === t.key ? 'bg-primary text-white' : 'hover:bg-muted'}`}>
              <t.icon className="h-4 w-4" />{t.label}
            </button>
          ))}
        </div>

        {tab === 'chronic' && (
          <div className="space-y-4">
            <div className="flex justify-end"><Button onClick={() => setShowAddChronic(true)}><Plus className="h-4 w-4 ml-2" />إضافة مرض مزمن</Button></div>
            {chronic.length === 0 ? (
              <Card><CardContent className="py-12 text-center text-muted-foreground">لا توجد أمراض مزمنة مسجلة</CardContent></Card>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {chronic.map((d: any, i: number) => (
                  <Card key={i}>
                    <CardContent className="p-4 space-y-2">
                      <div className="flex items-start gap-3">
                        <Activity className="h-5 w-5 text-primary mt-0.5" />
                        <div>
                          <p className="font-medium">{d.name}</p>
                          <p className="text-sm text-muted-foreground">تاريخ التشخيص: {d.diagnosedDate ? formatArabicDate(d.diagnosedDate) : '--'}</p>
                          {d.notes && <p className="text-sm mt-1">{d.notes}</p>}
                          {d.reminderInterval && (
                            <p className="text-xs text-amber-600 mt-1">تذكير كل {d.reminderInterval} يوم{d.nextReminder ? ` - التذكير القادم: ${formatArabicDate(d.nextReminder)}` : ''}</p>
                          )}
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === 'history' && (
          <div className="space-y-4">
            <div className="flex justify-end"><Button onClick={() => setShowAddHistory(true)}><Plus className="h-4 w-4 ml-2" />إضافة سجل</Button></div>
            {history.length === 0 ? (
              <Card><CardContent className="py-12 text-center text-muted-foreground">لا توجد سجلات طبية</CardContent></Card>
            ) : (
              <div className="space-y-3">
                {history.map((h: any, i: number) => (
                  <Card key={i}>
                    <CardContent className="p-4">
                      <div className="flex items-start gap-3">
                        <FileText className="h-5 w-5 text-primary mt-0.5" />
                        <div className="flex-1">
                          <div className="flex items-center justify-between">
                            <p className="font-medium">{h.diagnosis}</p>
                            <p className="text-xs text-muted-foreground">{h.date ? formatArabicDate(h.date) : ''}</p>
                          </div>
                          {h.prescription && <p className="text-sm text-muted-foreground mt-1">الوصفة: {h.prescription}</p>}
                          {h.attachments?.length > 0 && <p className="text-xs text-primary mt-1">مرفقات: {h.attachments.length}</p>}
                          {h.sharedWith?.length > 0 && (
                            <p className="text-xs text-amber-600 mt-1">مشارك مع {h.sharedWith.length} طبيب</p>
                          )}
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === 'treatment' && (
          <div className="space-y-3">
            {treatments.length === 0 ? (
              <Card><CardContent className="py-12 text-center text-muted-foreground">لا توجد علاجات مسجلة</CardContent></Card>
            ) : (
              treatments.map((t: any, i: number) => (
                <Card key={i}><CardContent className="p-4">
                  <div className="flex items-start gap-3">
                    <Stethoscope className="h-5 w-5 text-primary mt-0.5" />
                    <div className="flex-1">
                      <p className="font-medium whitespace-pre-wrap">{t.treatment}</p>
                      <p className="text-xs text-muted-foreground mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span>{t.doctor?.user?.name ? `د. ${t.doctor.user.name}` : ''}</span>
                        {t.familyMemberName && <><span>|</span><span className="text-primary">{t.familyMemberName}</span></>}
                        <span>|</span>
                        <Calendar className="h-3 w-3 inline" />{formatArabicDate(t.date)}
                      </p>
                    </div>
                  </div>
                </CardContent></Card>
              ))
            )}
          </div>
        )}

        {tab === 'visits' && (
          <div className="space-y-4">
            <div className="flex justify-end">
              <Button variant="outline" onClick={loadVisits} disabled={visitsLoading}>تحديث</Button>
            </div>
            {visitsLoading ? (
              <Card><CardContent className="py-12 text-center"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto" /></CardContent></Card>
            ) : myVisits.length === 0 ? (
              <Card><CardContent className="py-12 text-center text-muted-foreground">لا توجد زيارات مسجلة بعد</CardContent></Card>
            ) : (
              <div className="space-y-3">
                {myVisits.map((v: any) => (
                  <Card key={v._id}>
                    <CardContent className="p-4 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="font-semibold">{v.doctor?.user?.name || 'طبيب'} {v.doctor?.specialty ? `— ${v.doctor.specialty}` : ''}</p>
                        <span className="text-xs text-muted-foreground">{formatArabicDate(v.visitDate)}</span>
                      </div>
                      {v.chiefComplaint && <p className="text-sm"><span className="font-medium">الشكوى:</span> {v.chiefComplaint}</p>}
                      {v.diagnosis && <p className="text-sm"><span className="font-medium">التشخيص:</span> {v.diagnosis}</p>}
                      {(v.performedServices || []).length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {v.performedServices.map((s: any, i: number) => (
                            <span key={s._id || i} className="px-2 py-0.5 rounded-full text-xs bg-muted">
                              {s.serviceName}{s.quantity > 1 ? ` ×${s.quantity}` : ''}
                            </span>
                          ))}
                        </div>
                      )}
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === 'lab' && (
          <div className="space-y-4">
            <div className="flex justify-end"><Button onClick={() => setShowAddLab(true)}><Plus className="h-4 w-4 ml-2" />رفع تحليل</Button></div>
            {labResults.length === 0 ? (
              <Card><CardContent className="py-12 text-center text-muted-foreground">لا توجد تحاليل مرفوعة</CardContent></Card>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {labResults.map((l: any, i: number) => {
                  const Icon = l.file?.type ? getFileIcon(l.file.type) : File;
                  const viewer = l.file ? getEmbedUrl(l.file) : null;
                  const canPreview = viewer && viewer.type !== 'none';
                  return (
                    <Card key={l._id || i} className="group relative">
                      <CardContent className="p-4">
                        {l.file?.type === 'drive' && (
                          <div className="absolute top-2 left-2 bg-blue-100 dark:bg-blue-900 text-blue-700 dark:text-blue-300 text-xs px-2 py-0.5 rounded-full">Google Drive</div>
                        )}
                        <div className="flex items-start gap-3">
                          <div className="h-10 w-10 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                            <Icon className="h-5 w-5 text-primary" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between gap-2">
                              <p className="font-medium truncate">{l.name}</p>
                              <p className="text-xs text-muted-foreground shrink-0">{l.date ? formatArabicDate(l.date) : ''}</p>
                            </div>
                            {l.notes && <p className="text-sm text-muted-foreground mt-1 line-clamp-2">{l.notes}</p>}
                            {l.file?.url && (
                              <div className="mt-2 flex items-center gap-2">
                                {canPreview && (
                                  <button onClick={() => setPreviewLab(l)} className="text-xs text-primary hover:underline flex items-center gap-1">
                                    <Eye className="h-3 w-3" />عرض التحليل
                                  </button>
                                )}
                                <a href={l.file.url} target="_blank" rel="noopener noreferrer" className="text-xs text-muted-foreground hover:underline flex items-center gap-1">
                                  <Download className="h-3 w-3" />تحميل
                                </a>
                              </div>
                            )}
                          </div>
                        </div>
                        <button onClick={() => setDeleteConfirm({ id: l._id, name: l.name })} className="absolute top-2 right-2 opacity-0 group-hover:opacity-100 transition-opacity text-red-500 hover:text-red-700 p-1">
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Lab Preview Modal */}
      <Modal isOpen={!!previewLab} onClose={() => setPreviewLab(null)} title={previewLab?.name || ''} size="xl">
        {previewLab?.file && (() => {
          const viewer = getEmbedUrl(previewLab.file);
          if (viewer.type === 'image') {
            return <img src={viewer.url} alt={previewLab.name} className="max-w-full h-auto rounded-lg mx-auto" />;
          }
          if (viewer.type === 'pdf') {
            return (
              <div className="w-full h-[80vh]">
                <iframe src={viewer.url} className="w-full h-full rounded-lg" title={previewLab.name} />
                <div className="mt-2 flex justify-center gap-3">
                  <a href={previewLab.file.url} target="_blank" rel="noopener noreferrer" className="text-sm text-primary hover:underline">فتح PDF مباشر</a>
                  <a href={viewer.url} target="_blank" rel="noopener noreferrer" className="text-sm text-muted-foreground hover:underline">عرض عبر Google</a>
                </div>
              </div>
            );
          }
          if (viewer.type === 'drive' || viewer.type === 'doc') {
            return <iframe src={viewer.url} className="w-full h-[70vh] rounded-lg" title={previewLab.name} />;
          }
          return (
            <div className="text-center py-12">
              <p className="text-muted-foreground mb-4">لا يمكن عرض هذا النوع من الملفات داخل الموقع</p>
              <a href={previewLab.file.url} target="_blank" rel="noopener noreferrer">
                <Button><Download className="h-4 w-4 ml-2" />تحميل الملف</Button>
              </a>
            </div>
          );
        })()}
      </Modal>

      <Modal isOpen={showAddHistory} onClose={() => setShowAddHistory(false)} title="إضافة سجل طبي" size="md">
        <div className="space-y-4">
          <Input label="التشخيص" value={historyForm.diagnosis} onChange={(e) => setHistoryForm({ ...historyForm, diagnosis: e.target.value })} />
          <Input label="الوصفة الطبية" value={historyForm.prescription} onChange={(e) => setHistoryForm({ ...historyForm, prescription: e.target.value })} />
          <Button className="w-full" onClick={addHistory}>إضافة</Button>
        </div>
      </Modal>

      <Modal isOpen={showAddLab} onClose={() => { setShowAddLab(false); resetLabForm(); }} title="رفع تحليل" size="lg">
        <div className="space-y-4">
          <Input label="اسم التحليل" value={labForm.name} onChange={(e) => setLabForm({ ...labForm, name: e.target.value })} />

          <div className="flex gap-2 border-b pb-2">
            {([{ key: 'file', label: 'رفع ملف' }, { key: 'drive', label: 'Google Drive' }, { key: 'url', label: 'رابط مباشر' }] as const).map((opt) => (
              <button key={opt.key} onClick={() => setLabFileType(opt.key)} className={`px-3 py-1.5 text-sm rounded-t-lg transition-colors ${labFileType === opt.key ? 'bg-primary text-white' : 'hover:bg-muted'}`}>
                {opt.label}
              </button>
            ))}
          </div>

          {labFileType === 'file' && (
            <div className="space-y-3">
              <div className="border-2 border-dashed rounded-xl p-6 text-center hover:border-primary transition-colors cursor-pointer relative">
                <input type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx,.xls,.xlsx" onChange={handleLabFileChange} className="absolute inset-0 opacity-0 cursor-pointer" />
                {labFile ? (
                  <div>
                    <File className="h-8 w-8 mx-auto mb-2 text-primary" />
                    <p className="text-sm font-medium">{labFile.name}</p>
                    <p className="text-xs text-muted-foreground">{(labFile.size / 1024 / 1024).toFixed(1)} MB</p>
                  </div>
                ) : (
                  <div>
                    <Upload className="h-8 w-8 mx-auto mb-2 text-muted-foreground" />
                    <p className="text-sm text-muted-foreground">اضغط لاختيار ملف أو اسحب الملف إلى هنا</p>
                    <p className="text-xs text-muted-foreground mt-1">PDF, صور, Word, Excel (حد أقصى 20 MB)</p>
                  </div>
                )}
              </div>

              {labFile && !uploadedFile && (
                <Button onClick={uploadCurrentFile} loading={labUploading} className="w-full">
                  <Upload className="h-4 w-4 ml-2" />رفع الملف إلى الخادم
                </Button>
              )}

              {uploadedFile && (
                <div className="bg-green-50 dark:bg-green-900/20 rounded-lg p-3 flex items-center gap-2 text-sm text-green-700 dark:text-green-300">
                  <FileText className="h-4 w-4" /> تم رفع الملف بنجاح
                </div>
              )}
            </div>
          )}

          {labFileType === 'drive' && (
            <div className="space-y-2">
              <Input
                label="رابط Google Drive"
                placeholder="https://drive.google.com/file/d/..."
                value={labFileUrl}
                onChange={(e) => setLabFileUrl(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">انسخ رابط المشاركة من Google Drive والصقه هنا (تأكد من أن الملف عام أو أن الرابط مفعل)</p>
              {labFileUrl && getDriveFileId(labFileUrl) && (
                <div className="bg-blue-50 dark:bg-blue-900/20 rounded-lg p-3 flex items-center gap-2 text-sm text-blue-700 dark:text-blue-300">
                  <LinkIcon className="h-4 w-4" /> تم التعرف على رابط Drive
                </div>
              )}
            </div>
          )}

          {labFileType === 'url' && (
            <Input label="رابط مباشر للملف" placeholder="https://..." value={labFileUrl} onChange={(e) => setLabFileUrl(e.target.value)} />
          )}

          <Input label="ملاحظات" value={labForm.notes} onChange={(e) => setLabForm({ ...labForm, notes: e.target.value })} />
          <Button className="w-full" onClick={addLab} disabled={labFileType === 'file' && !!labFile && !uploadedFile}>إضافة التحليل</Button>
        </div>
      </Modal>

      <Modal isOpen={!!deleteConfirm} onClose={() => setDeleteConfirm(null)} title="تأكيد الحذف" size="sm">
        <div className="text-center space-y-4 py-2">
          <p className="text-muted-foreground">هل أنت متأكد من حذف التحليل: <span className="font-semibold text-foreground">{deleteConfirm?.name}</span>؟</p>
          <p className="text-xs text-red-500">هذا الإجراء لا يمكن التراجع عنه</p>
          <div className="flex gap-3">
            <Button variant="outline" className="flex-1" onClick={() => setDeleteConfirm(null)}>إلغاء</Button>
            <Button className="flex-1 bg-red-600 hover:bg-red-700" onClick={() => { if (deleteConfirm) deleteLab(deleteConfirm.id); setDeleteConfirm(null); }}>حذف</Button>
          </div>
        </div>
      </Modal>

      <Modal isOpen={showAddChronic} onClose={() => setShowAddChronic(false)} title="إضافة مرض مزمن" size="md">
        <div className="space-y-4">
          <Input label="اسم المرض" value={chronicForm.name} onChange={(e) => setChronicForm({ ...chronicForm, name: e.target.value })} />
          <Input label="تاريخ التشخيص" type="date" value={chronicForm.diagnosedDate} onChange={(e) => setChronicForm({ ...chronicForm, diagnosedDate: e.target.value })} />
          <Input label="ملاحظات" value={chronicForm.notes} onChange={(e) => setChronicForm({ ...chronicForm, notes: e.target.value })} />
          <Input label="التذكير (كل كام يوم؟)" type="number" value={chronicForm.reminderInterval} onChange={(e) => setChronicForm({ ...chronicForm, reminderInterval: e.target.value })} />
          <Button className="w-full" onClick={addChronic}>إضافة</Button>
        </div>
      </Modal>
    </DashboardLayout>
  );
}
