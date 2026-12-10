'use client';
import { DATE_LOCALE } from '@/lib/format';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { DashboardLayout } from '@/components/shared/DashboardLayout';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { visitApi, catalogApi } from '@/lib/api';
import toast from 'react-hot-toast';
import {
  Stethoscope,
  ClipboardList,
  Plus,
  Trash2,
  CheckCircle2,
  Lock,
  Search,
} from 'lucide-react';

/* Clinical workspace — WHAT was done lives here; WHAT it costs never does.
   The catalog endpoint is price-free by contract (server strips money). */
interface CatalogItem {
  _id: string;
  code: string;
  name: string;
  category: string;
}
interface PerformedLine {
  _id?: string;
  serviceCode: string;
  serviceName: string;
  quantity: number;
  performedByName?: string;
}
interface VisitData {
  _id: string;
  status: 'in_progress' | 'completed' | 'cancelled';
  chiefComplaint?: string;
  diagnosis?: string;
  clinicalNotes?: string;
  treatmentPlan?: string;
  followUpInstructions?: string;
  vitals?: Record<string, number | undefined>;
  performedServices: PerformedLine[];
  completedAt?: string;
}

const categoryLabels: Record<string, string> = {
  consultation: 'استشارات',
  lab: 'تحاليل',
  imaging: 'أشعة',
  procedure: 'إجراءات',
  other: 'أخرى',
};

export default function ClinicalVisitWorkspacePage() {
  const params = useParams<{ visitId: string }>();
  const router = useRouter();
  const visitId = params?.visitId as string;

  const [visit, setVisit] = useState<VisitData | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingDoc, setSavingDoc] = useState(false);
  const [completing, setCompleting] = useState(false);

  /* documentation form */
  const [diagnosis, setDiagnosis] = useState('');
  const [clinicalNotes, setClinicalNotes] = useState('');
  const [treatmentPlan, setTreatmentPlan] = useState('');
  const [followUpInstructions, setFollowUpInstructions] = useState('');
  const [vitals, setVitals] = useState({
    temperature: '',
    heartRate: '',
    bloodPressureSystolic: '',
    bloodPressureDiastolic: '',
    weight: '',
    oxygenSaturation: '',
  });

  /* service picker */
  const [catalog, setCatalog] = useState<CatalogItem[]>([]);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [addingServiceId, setAddingServiceId] = useState<string | null>(null);
  const [quantity, setQuantity] = useState<Record<string, number>>({});

  const loadVisit = useCallback(() => {
    if (!visitId) return;
    return visitApi
      .get(visitId)
      .then((res) => {
        const v = res.data.visit;
        setVisit(v);
        setDiagnosis(v.diagnosis || '');
        setClinicalNotes(v.clinicalNotes || '');
        setTreatmentPlan(v.treatmentPlan || '');
        setFollowUpInstructions(v.followUpInstructions || '');
        const vt = v.vitals || {};
        setVitals({
          temperature: vt.temperature != null ? String(vt.temperature) : '',
          heartRate: vt.heartRate != null ? String(vt.heartRate) : '',
          bloodPressureSystolic: vt.bloodPressureSystolic != null ? String(vt.bloodPressureSystolic) : '',
          bloodPressureDiastolic: vt.bloodPressureDiastolic != null ? String(vt.bloodPressureDiastolic) : '',
          weight: vt.weight != null ? String(vt.weight) : '',
          oxygenSaturation: vt.oxygenSaturation != null ? String(vt.oxygenSaturation) : '',
        });
      })
      .catch(() => toast.error('تعذر تحميل الزيارة'))
      .finally(() => setLoading(false));
  }, [visitId]);

  useEffect(() => {
    loadVisit();
    catalogApi.list().then((r) => setCatalog(r.data.services || [])).catch(() => {});
  }, [loadVisit]);

  const editable = visit?.status === 'in_progress';

  const filteredCatalog = useMemo(() => {
    const q = query.trim().toLowerCase();
    return catalog.filter(
      (s) =>
        (!category || s.category === category) &&
        (!q || s.name.toLowerCase().includes(q) || s.code.toLowerCase().includes(q))
    );
  }, [catalog, query, category]);

  const addService = async (serviceId: string) => {
    try {
      setAddingServiceId(serviceId);
      const res = await visitApi.addService(visitId, serviceId, quantity[serviceId] || 1);
      setVisit(res.data.visit);
      toast.success('تمت إضافة الخدمة');
      setQuantity((q) => ({ ...q, [serviceId]: 1 }));
    } catch {
      /* interceptor toasts */
    } finally {
      setAddingServiceId(null);
    }
  };

  const removeService = async (itemId?: string) => {
    if (!itemId) return;
    try {
      const res = await visitApi.removeService(visitId, itemId);
      setVisit(res.data.visit);
      toast.success('تم حذف الخدمة');
    } catch {
      /* interceptor */
    }
  };

  const saveDocumentation = async () => {
    setSavingDoc(true);
    try {
      await visitApi.update(visitId, {
        diagnosis,
        clinicalNotes,
        treatmentPlan,
        followUpInstructions,
        vitals: Object.fromEntries(
          Object.entries(vitals)
            .filter(([, v]) => v !== '')
            .map(([k, v]) => [k, Number(v)])
        ),
      });
      toast.success('تم حفظ التوثيق الطبي');
      loadVisit();
    } catch {
      /* interceptor */
    } finally {
      setSavingDoc(false);
    }
  };

  const completeEncounter = async () => {
    if (!diagnosis.trim() && !clinicalNotes.trim()) {
      toast.error('وثّق التشخيص أو الملاحظات الإكلينيكية قبل الإكمال');
      return;
    }
    setCompleting(true);
    try {
      await saveDocumentationRequest();
      const res = await visitApi.complete(visitId);
      setVisit(res.data.visit);
      toast.success('تم إكمال الزيارة — يمكن للاستقبال إصدار الفاتورة الآن');
    } catch {
      /* interceptor */
    } finally {
      setCompleting(false);
    }
  };

  const saveDocumentationRequest = async () => {
    await visitApi.update(visitId, {
      diagnosis,
      clinicalNotes,
      treatmentPlan,
      followUpInstructions,
      vitals: Object.fromEntries(
        Object.entries(vitals)
          .filter(([, v]) => v !== '')
          .map(([k, v]) => [k, Number(v)])
      ),
    });
  };

  if (loading) {
    return (
      <DashboardLayout allowedRoles={['doctor']}>
        <Card><CardContent className="p-10 text-center"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto" /></CardContent></Card>
      </DashboardLayout>
    );
  }

  if (!visit) {
    return (
      <DashboardLayout allowedRoles={['doctor']}>
        <Card><CardContent className="p-10 text-center text-muted-foreground">الزيارة غير موجودة</CardContent></Card>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout allowedRoles={['doctor']}>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold flex items-center gap-2">
              <Stethoscope className="h-6 w-6 text-primary" /> شاشة الزيارة الإكلينيكية
            </h1>
            <p className="text-muted-foreground mt-1 text-sm">توثيق الكشف والخدمات المنفذة — بدون أي بيانات مالية</p>
          </div>
          <div className="flex items-center gap-2">
            {editable ? (
              <Badge>قيد التوثيق</Badge>
            ) : (
              <Badge variant="secondary" className="gap-1"><Lock className="h-3 w-3" /> مكتملة — للقراءة فقط</Badge>
            )}
            <Button variant="ghost" size="sm" onClick={() => router.back()}>رجوع</Button>
          </div>
        </div>

        {/* Documentation */}
        <Card>
          <CardContent className="p-4 space-y-3">
            <h2 className="font-semibold flex items-center gap-2"><ClipboardList className="h-4 w-4 text-primary" /> التوثيق الطبي</h2>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
              <Input label="الحرارة °م" disabled={!editable} value={vitals.temperature} onChange={(e: any) => setVitals({ ...vitals, temperature: e.target.value })} type="number" />
              <Input label="النبض" disabled={!editable} value={vitals.heartRate} onChange={(e: any) => setVitals({ ...vitals, heartRate: e.target.value })} type="number" />
              <Input label="الوزن kg" disabled={!editable} value={vitals.weight} onChange={(e: any) => setVitals({ ...vitals, weight: e.target.value })} type="number" />
              <Input label="ضغط انقباضي" disabled={!editable} value={vitals.bloodPressureSystolic} onChange={(e: any) => setVitals({ ...vitals, bloodPressureSystolic: e.target.value })} type="number" />
              <Input label="ضغط انبساطي" disabled={!editable} value={vitals.bloodPressureDiastolic} onChange={(e: any) => setVitals({ ...vitals, bloodPressureDiastolic: e.target.value })} type="number" />
              <Input label="SpO₂ %" disabled={!editable} value={vitals.oxygenSaturation} onChange={(e: any) => setVitals({ ...vitals, oxygenSaturation: e.target.value })} type="number" />
            </div>
            <Input label="التشخيص *" disabled={!editable} value={diagnosis} onChange={(e: any) => setDiagnosis(e.target.value)} />
            <Input label="ملاحظات سريرية" disabled={!editable} value={clinicalNotes} onChange={(e: any) => setClinicalNotes(e.target.value)} />
            <Input label="خطة العلاج" disabled={!editable} value={treatmentPlan} onChange={(e: any) => setTreatmentPlan(e.target.value)} />
            <Input label="تعليمات المتابعة" disabled={!editable} value={followUpInstructions} onChange={(e: any) => setFollowUpInstructions(e.target.value)} />
            {editable && (
              <div className="flex justify-end pt-1">
                <Button variant="outline" loading={savingDoc} onClick={saveDocumentation}>حفظ التوثيق</Button>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Performed services */}
        <Card>
          <CardContent className="p-4 space-y-3">
            <h2 className="font-semibold">الخدمات المنفذة</h2>

            {visit.performedServices.length === 0 ? (
              <p className="text-sm text-muted-foreground">لم تُسجل خدمات بعد — الزيارة بدون خدمات صالحة (متابعة إدارية مجانية)</p>
            ) : (
              <div className="space-y-2">
                {visit.performedServices.map((line) => (
                  <div key={line._id} className="flex items-center justify-between rounded-lg border p-3">
                    <div className="min-w-0">
                      <p className="font-medium truncate">{line.serviceName}</p>
                      <p className="text-xs text-muted-foreground" dir="ltr">{line.serviceCode} • ×{line.quantity}</p>
                    </div>
                    {editable && (
                      <Button size="icon" variant="ghost" className="text-destructive" onClick={() => removeService(line._id)}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            )}

            {editable && (
              <>
                <div className="flex flex-wrap gap-2 items-center pt-2">
                  <div className="relative flex-1 min-w-[200px]">
                    <Search className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <input
                      className="w-full rounded-md border bg-background px-9 py-2 text-sm"
                      placeholder="ابحث بالاسم أو الكود…"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                    />
                  </div>
                  <select
                    className="rounded-md border bg-background px-3 py-2 text-sm"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                  >
                    <option value="">كل التصنيفات</option>
                    {Object.entries(categoryLabels).map(([k, label]) => (
                      <option key={k} value={k}>{label}</option>
                    ))}
                  </select>
                </div>
                <div className="grid gap-2 md:grid-cols-2 max-h-72 overflow-y-auto">
                  {filteredCatalog.map((s) => (
                    <div key={s._id} className="flex items-center gap-2 rounded-lg border p-2.5">
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium truncate">{s.name}</p>
                        <p className="text-xs text-muted-foreground" dir="ltr">{s.code}</p>
                      </div>
                      <select
                        className="rounded-md border bg-background px-1.5 py-1 text-xs"
                        value={quantity[s._id] || 1}
                        onChange={(e) => setQuantity({ ...quantity, [s._id]: Number(e.target.value) })}
                      >
                        {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
                          <option key={n} value={n}>{n}</option>
                        ))}
                      </select>
                      <Button size="sm" variant="outline" disabled={addingServiceId === s._id} onClick={() => addService(s._id)}>
                        <Plus className="h-4 w-4 ml-1" /> إضافة
                      </Button>
                    </div>
                  ))}
                  {filteredCatalog.length === 0 && (
                    <p className="text-sm text-muted-foreground col-span-2 text-center py-4">لا نتائج مطابقة</p>
                  )}
                </div>
              </>
            )}

            {editable && (
              <div className="flex justify-end pt-2 border-t">
                <Button loading={completing} onClick={completeEncounter}>
                  <CheckCircle2 className="h-4 w-4 ml-1" /> إكمال الزيارة
                </Button>
              </div>
            )}
            {!editable && visit.completedAt && (
              <p className="text-xs text-muted-foreground text-left" dir="ltr">
                Completed {new Date(visit.completedAt).toLocaleString(DATE_LOCALE)}
              </p>
            )}
          </CardContent>
        </Card>
      </div>
    </DashboardLayout>
  );
}
