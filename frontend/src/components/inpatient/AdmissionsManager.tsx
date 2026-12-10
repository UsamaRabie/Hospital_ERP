'use client';
import RowActions from '@/components/shared/RowActions';
import { DATE_LOCALE } from '@/lib/format';

import { useCallback, useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Modal } from '@/components/ui/modal';
import { Select } from '@/components/ui/select';
import Pagination, { PaginationState } from '@/components/shared/Pagination';
import AdmitModal from '@/components/inpatient/AdmitModal';
import { inpatientApi, doctorApi } from '@/lib/api';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';
import { useAppSelector } from '@/hooks/redux';
import toast from 'react-hot-toast';
import { BedDouble, PlusCircle, Eye, CalendarClock, UserRound, Stethoscope } from 'lucide-react';

interface AdmissionRow {
  _id: string;
  admissionNumber?: string;
  status: string;
  admissionType?: string;
  admissionReason?: string;
  admittedAt?: string;
  expectedDischargeDate?: string;
  activeFlag?: boolean;
  patient?: { _id: string; name: string; mrn?: string };
  ward?: { _id: string; name: string };
  room?: { roomNumber: string };
  bed?: { bedNumber: string };
  attendingDoctor?: { _id: string; name: string } | string;
  consultingDoctors?: Array<{ _id: string; name: string } | string>;
  branch?: { _id: string; name: string } | string;
}

const statusMeta: Record<string, { label: string; variant: 'default' | 'destructive' | 'success' | 'outline' }> = {
  admitted: { label: 'منوم', variant: 'default' },
  on_leave: { label: 'إجازة', variant: 'outline' },
  transferred: { label: 'منقول', variant: 'outline' },
  ready_for_discharge: { label: 'جاهز للخروج', variant: 'success' },
  discharged: { label: 'خرج', variant: 'success' },
  cancelled: { label: 'ملغي', variant: 'destructive' },
};

interface Detail {
  _id: string;
  admissionNumber?: string;
  status: string;
  admissionType?: string;
  admissionReason?: string;
  admittedAt?: string;
  expectedDischargeDate?: string;
  activeFlag?: boolean;
  lengthOfStayDays?: number;
  patient?: { _id: string; name: string; mrn?: string; gender?: string };
  branch?: { _id: string; name: string };
  ward?: { _id: string; name: string };
  room?: { roomNumber: string };
  bed?: { bedNumber: string };
  attendingDoctor?: { _id: string; name: string };
  admittingDoctor?: { _id: string; name: string };
  consultingDoctors?: Array<{ _id: string; name: string }>;
}

export default function AdmissionsManager() {
  const user = useAppSelector((s) => s.auth.user);
  const canAdmit = hasPermission(user?.permissions, PERMISSIONS.INPATIENT_ADMISSION_REQUEST) || hasPermission(user?.permissions, PERMISSIONS.INPATIENT_ADMISSION_APPROVE);
  const canAssignDoctor = hasPermission(user?.permissions, PERMISSIONS.INPATIENT_DOCTOR_ASSIGN);
  const canAssignNurse = hasPermission(user?.permissions, PERMISSIONS.INPATIENT_NURSE_ASSIGN);
  const canDischarge = hasPermission(user?.permissions, PERMISSIONS.INPATIENT_DISCHARGE);

  const [rows, setRows] = useState<AdmissionRow[]>([]);
  const [status, setStatus] = useState('admitted');
  const [pageState, setPageState] = useState<PaginationState>({ page: 1, pages: 1, total: 0 });
  const [loading, setLoading] = useState(true);
  const [admitOpen, setAdmitOpen] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await inpatientApi.admissions({ status: status || undefined, page: pageState.page, limit: 10 });
      const d = res.data as { items?: AdmissionRow[]; pagination?: PaginationState };
      setRows(d.items || []);
      if (d.pagination) setPageState(d.pagination);
    } catch {
      toast.error('تعذر تحميل حالات التنويم');
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, pageState.page]);

  useEffect(() => { void load(); }, [load]);

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <CardTitle className="flex items-center gap-2 text-lg"><BedDouble className="h-5 w-5 text-primary" /> حالات التنويم</CardTitle>
          <div className="flex items-center gap-2">
            <Select
              label=""
              value={status}
              onChange={(e) => { setStatus(e.target.value); setPageState((p) => ({ ...p, page: 1 })); }}
              options={[
                { value: 'admitted', label: 'منوم حالياً' },
                { value: '', label: 'الكل' },
                { value: 'on_leave', label: 'إجازة' },
                { value: 'ready_for_discharge', label: 'جاهز للخروج' },
                { value: 'discharged', label: 'خرج' },
                { value: 'cancelled', label: 'ملغي' },
              ]}
            />
            {canAdmit && (
              <Button size="sm" onClick={() => setAdmitOpen(true)}>
                <PlusCircle className="h-4 w-4 ml-1" /> تنويم جديد
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-right text-muted-foreground border-b">
                  <th className="py-2 px-3">المريض</th>
                  <th className="py-2 px-3">السرير</th>
                  <th className="py-2 px-3">الجناح</th>
                  <th className="py-2 px-3">الطبيب المعالج</th>
                  <th className="py-2 px-3">الحالة</th>
                  <th className="py-2 px-3">إجراءات</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={6} className="py-8 text-center text-muted-foreground">جارٍ التحميل...</td></tr>
                ) : rows.length === 0 ? (
                  <tr><td colSpan={6} className="py-8 text-center text-muted-foreground">لا توجد حالات تنويم</td></tr>
                ) : (
                  rows.map((a) => {
                    const m = statusMeta[a.status] || { label: a.status, variant: 'outline' as const };
                    return (
                      <tr key={a._id} className="border-b last:border-0 hover:bg-muted/40">
                        <td className="py-2 px-3">
                          <p className="font-medium">{a.patient?.name}</p>
                          <p className="font-mono text-xs text-muted-foreground">{a.patient?.mrn} · {a.admissionNumber}</p>
                        </td>
                        <td className="py-2 px-3">{a.bed?.bedNumber} <span className="text-xs text-muted-foreground">({a.room?.roomNumber})</span></td>
                        <td className="py-2 px-3">{a.ward?.name}</td>
                        <td className="py-2 px-3">{typeof a.attendingDoctor === 'object' ? a.attendingDoctor?.name : a.attendingDoctor || '-'}</td>
                        <td className="py-2 px-3"><Badge variant={m.variant}>{m.label}</Badge></td>
                        <td className="py-2 px-3"><RowActions>
                          <Button size="sm" variant="outline" onClick={() => setDetailId(a._id)}>
                            <Eye className="h-4 w-4 ml-1" /> تفاصيل
                          </Button>
                        </RowActions></td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
          <div className="mt-4"><Pagination {...pageState} onChange={(page) => setPageState((p) => ({ ...p, page }))} label="حالة" /></div>
        </CardContent>
      </Card>

      <AdmitModal open={admitOpen} onClose={() => setAdmitOpen(false)} onDone={load} />

      {detailId && (
        <AdmissionDetail
          id={detailId}
          onClose={() => setDetailId(null)}
          onChanged={load}
          canAssignDoctor={canAssignDoctor}
          canAssignNurse={canAssignNurse}
          canDischarge={canDischarge}
        />
      )}
    </div>
  );
}

function AdmissionDetail({ id, onClose, onChanged, canAssignDoctor, canAssignNurse, canDischarge }: {
  id: string;
  onClose: () => void;
  onChanged: () => void;
  canAssignDoctor: boolean;
  canAssignNurse: boolean;
  canDischarge: boolean;
}) {
  const [d, setD] = useState<Detail | null>(null);
  const [doctors, setDoctors] = useState<Array<{ _id: string; name: string }>>([]);
  const [nurses, setNurses] = useState<Array<{ _id: string; name: string; role?: string }>>([]);
  const [attending, setAttending] = useState('');
  const [consulting, setConsulting] = useState('');
  const [nurse, setNurse] = useState('');
  const [nurseRole, setNurseRole] = useState('assigned_nurse');

  const load = useCallback(async () => {
    try {
      const res = await inpatientApi.admission(id);
      setD(res.data as Detail);
      doctorApi.getAll({ limit: 200 }).then((r) => setDoctors(((r.data as { doctors?: Array<{ _id: string; name: string }> }).doctors) || [])).catch(() => undefined);
      inpatientApi.staff().then((r) => setNurses(((r.data as { staff?: Array<{ _id: string; name: string; role: string }> }).staff || []).filter((x) => x.role === 'nurse'))).catch(() => undefined);
    } catch {
      toast.error('تعذر تحميل تفاصيل التنويم');
    }
  }, [id]);

  useEffect(() => { void load(); }, [load]);

  const act = async (fn: () => Promise<unknown>, msg: string) => {
    try {
      await fn();
      toast.success(msg);
      await load();
      onChanged();
    } catch (e) {
      const m = (e as { response?: { data?: { message?: string } } }).response?.data?.message;
      toast.error(m || 'تعذر تنفيذ العملية');
    }
  };

  const assignAttending = () => {
    if (!attending) return;
    void act(() => inpatientApi.assignAttendingDoctor(id, attending), 'تم تعيين الطبيب المعالج');
  };

  const assignConsulting = () => {
    if (!consulting) return;
    void act(() => inpatientApi.addConsultingDoctor(id, consulting), 'تم إضافة الطبيب الاستشاري');
  };

  const assignNurse = () => {
    if (!nurse) return;
    void act(() => inpatientApi.assignNurse(id, { employeeId: nurse, role: nurseRole }), 'تم تعيين الممرض');
  };

  const applyOnLeave = () => void act(() => inpatientApi.setAdmissionOnLeave(id), 'تم تحويل المريض لإجازة');
  const applyReturn = () => void act(() => inpatientApi.returnAdmission(id), 'تم إرجاع المريض من الإجازة');
  const applyCancel = async () => {
    const reason = prompt('سبب إلغاء التنويم:')?.trim();
    if (!reason) return;
    await act(() => inpatientApi.cancelAdmission(id, reason), 'تم إلغاء التنويم');
  };

  return (
    <Modal isOpen onClose={onClose} title={`تفاصيل التنويم ${d?.admissionNumber ?? ''}`} size="lg">
      {!d ? (
        <p className="py-6 text-center text-muted-foreground">جارٍ التحميل...</p>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-2 md:grid-cols-3 gap-3 text-sm">
            <div><p className="text-muted-foreground text-xs">المريض</p><p className="font-medium">{d.patient?.name}</p><p className="font-mono text-xs text-muted-foreground">{d.patient?.mrn}</p></div>
            <div><p className="text-muted-foreground text-xs">السرير</p><p className="font-medium">{d.bed?.bedNumber} / {d.room?.roomNumber}</p></div>
            <div><p className="text-muted-foreground text-xs">الجناح</p><p className="font-medium">{d.ward?.name}</p></div>
            <div><p className="text-muted-foreground text-xs">الفرع</p><p className="font-medium">{typeof d.branch === 'object' ? d.branch?.name : d.branch || '-'}</p></div>
            <div><p className="text-muted-foreground text-xs">الحالة</p>{(statusMeta[d.status]?.label) || d.status}</div>
            <div><p className="text-muted-foreground text-xs">طول الإقامة (أيام)</p><p className="font-medium">{d.lengthOfStayDays ?? 0}</p></div>
            <div className="col-span-2"><p className="text-muted-foreground text-xs">السبب</p><p className="font-medium">{d.admissionReason}</p></div>
            <div><p className="text-muted-foreground text-xs">تاريخ الخروج المتوقع</p><p className="font-medium">{d.expectedDischargeDate ? new Date(d.expectedDischargeDate).toLocaleDateString(DATE_LOCALE) : '-'}</p></div>
            <div><p className="text-muted-foreground text-xs">الطبيب المعالج</p><p className="font-medium flex items-center gap-1"><Stethoscope className="h-3 w-3" /> {d.attendingDoctor?.name || '-'}</p></div>
            <div><p className="text-muted-foreground text-xs">الطبيب المشرف</p><p className="font-medium">{d.admittingDoctor?.name || '-'}</p></div>
            <div><p className="text-muted-foreground text-xs">الاستشاريون</p><p className="font-medium">{(d.consultingDoctors || []).map((c) => c.name).join('، ') || '-'}</p></div>
          </div>

          <div className="rounded-lg border border-border/60 p-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
            {canAssignDoctor && (
              <>
                <div className="flex gap-2 items-end">
                  <Select label="الطبيب المعالج" value={attending} onChange={(e) => setAttending(e.target.value)} options={doctors.map((x) => ({ value: x._id, label: x.name }))} />
                  <Button size="sm" onClick={assignAttending}>تعيين</Button>
                </div>
                <div className="flex gap-2 items-end">
                  <Select label="طبيب استشاري" value={consulting} onChange={(e) => setConsulting(e.target.value)} options={doctors.map((x) => ({ value: x._id, label: x.name }))} />
                  <Button size="sm" onClick={assignConsulting}>إضافة</Button>
                </div>
              </>
            )}
            {canAssignNurse && (
              <div className="flex gap-2 items-end">
                <Select label="الممرض" value={nurse} onChange={(e) => setNurse(e.target.value)} options={nurses.map((x) => ({ value: x._id, label: x.name }))} />
                <Select label="الدور" value={nurseRole} onChange={(e) => setNurseRole(e.target.value)} options={[{ value: 'assigned_nurse', label: 'مسند' }, { value: 'primary_nurse', label: 'أساسي' }]} />
                <Button size="sm" onClick={assignNurse}>تعيين</Button>
              </div>
            )}
          </div>

          {(canDischarge || canAssignNurse) && (
            <div className="flex flex-wrap justify-end gap-2">
              {d.status === 'admitted' && canAssignNurse && (
                <Button size="sm" variant="outline" onClick={applyOnLeave}><CalendarClock className="h-4 w-4 ml-1" /> إجازة</Button>
              )}
              {d.status === 'on_leave' && canAssignNurse && (
                <Button size="sm" variant="success" onClick={applyReturn}><UserRound className="h-4 w-4 ml-1" /> إرجاع</Button>
              )}
              {(d.status === 'admitted' || d.status === 'on_leave') && canDischarge && (
                <Button size="sm" variant="destructive" onClick={applyCancel}>إلغاء التنويم</Button>
              )}
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
