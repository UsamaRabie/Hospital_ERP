'use client';

import { useCallback, useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Modal } from '@/components/ui/modal';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import Pagination, { PaginationState } from '@/components/shared/Pagination';
import { insuranceApi } from '@/lib/api';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';
import { useAppSelector } from '@/hooks/redux';
import toast from 'react-hot-toast';
import { CheckCircle, XCircle, Search, ClipboardCheck } from 'lucide-react';

interface EligibilityRow {
  _id: string;
  patient: { _id: string; name: string };
  company: { _id: string; name: string };
  policy: { policyNumber: string };
  status: string;
  checkedAt: string;
  notes: string;
}

interface CompanyOption { _id: string; name: string; value: string; label: string; }

const statusBadge = (s: string) => {
  if (s === 'eligible') return <Badge className="bg-emerald-100 text-emerald-700 border-emerald-200">مؤهل</Badge>;
  if (s === 'ineligible') return <Badge variant="destructive">غير مؤهل</Badge>;
  if (s === 'pending') return <Badge variant="secondary">قيد المراجعة</Badge>;
  return <Badge variant="secondary">{s}</Badge>;
};

export default function EligibilityChecker() {
  const user = useAppSelector((s) => s.auth.user);
  const canVerify = hasPermission(user?.permissions, PERMISSIONS.INSURANCE_VERIFY_ELIGIBILITY);

  const [rows, setRows] = useState<EligibilityRow[]>([]);
  const [pageState, setPageState] = useState<PaginationState>({ page: 1, pages: 1, total: 0 });
  const [loading, setLoading] = useState(true);

  const [checkOpen, setCheckOpen] = useState(false);
  const [checkForm, setCheckForm] = useState({ patientId: '', companyId: '', policyId: '' });
  const [checkResult, setCheckResult] = useState<{ eligible: boolean; message: string } | null>(null);
  const [checking, setChecking] = useState(false);

  const [companyOptions, setCompanyOptions] = useState<CompanyOption[]>([]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await insuranceApi.listEligibility({ page: pageState.page, limit: 15 });
      const d = res.data as { records?: EligibilityRow[]; pagination?: PaginationState };
      setRows(d.records || []);
      if (d.pagination) setPageState(d.pagination);
    } catch {
      toast.error('تعذر تحميل سجل التأهيل');
    } finally {
      setLoading(false);
    }
  }, [pageState.page]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    insuranceApi.listCompanies({ limit: 500 })
      .then((r) => { setCompanyOptions((r.data as { companies?: CompanyOption[] }).companies?.map((c) => ({ _id: c._id, name: c.name, value: c._id, label: c.name })) || []); })
      .catch(() => undefined);
  }, []);

  const runCheck = async () => {
    if (!checkForm.patientId || !checkForm.companyId || !checkForm.policyId) {
      return toast.error('يجب تعبئة جميع الحقول');
    }
    setChecking(true);
    setCheckResult(null);
    try {
      const res = await insuranceApi.checkEligibility(checkForm);
      const d = res.data as { eligible: boolean; message: string };
      setCheckResult(d);
      void load();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(msg || 'فشل التحقق من التأهيل');
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <CardTitle className="flex items-center gap-2 text-lg"><ClipboardCheck className="h-5 w-5 text-primary" /> التحقق من التأهيل</CardTitle>
          {canVerify && (
            <Button onClick={() => { setCheckOpen(true); setCheckResult(null); setCheckForm({ patientId: '', companyId: '', policyId: '' }); }} size="sm"><CheckCircle className="h-4 w-4 ml-1" /> فحص جديد</Button>
          )}
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-right text-muted-foreground border-b">
                  <th className="py-2 px-3">المريض</th>
                  <th className="py-2 px-3">الشركة</th>
                  <th className="py-2 px-3">رقم البوليصة</th>
                  <th className="py-2 px-3">النتيجة</th>
                  <th className="py-2 px-3">التاريخ</th>
                  <th className="py-2 px-3">ملاحظات</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={6} className="py-8 text-center text-muted-foreground">جارٍ التحميل...</td></tr>
                ) : rows.length === 0 ? (
                  <tr><td colSpan={6} className="py-8 text-center text-muted-foreground">لا يوجد سجل تأهيل</td></tr>
                ) : rows.map((row) => (
                  <tr key={row._id} className="border-b last:border-0 hover:bg-muted/40">
                    <td className="py-2 px-3">{row.patient?.name || '-'}</td>
                    <td className="py-2 px-3">{row.company?.name || '-'}</td>
                    <td className="py-2 px-3 font-mono text-xs">{row.policy?.policyNumber || '-'}</td>
                    <td className="py-2 px-3">{statusBadge(row.status)}</td>
                    <td className="py-2 px-3 text-xs">{row.checkedAt ? new Date(row.checkedAt).toLocaleDateString('ar-EG') : '-'}</td>
                    <td className="py-2 px-3 text-xs">{row.notes || '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination {...pageState} onChange={(page) => setPageState((p) => ({ ...p, page }))} />
        </CardContent>
      </Card>

      <Modal isOpen={checkOpen} onClose={() => setCheckOpen(false)} title="فحص التأهيل">
        <div className="space-y-3">
          <Input label="رقم المريض (ID)" value={checkForm.patientId} onChange={(e) => setCheckForm({ ...checkForm, patientId: e.target.value })} placeholder="أدخل معرّف المريض" />
          <Select label="شركة التأمين" value={checkForm.companyId} onChange={(e) => setCheckForm({ ...checkForm, companyId: e.target.value })} options={[{ value: '', label: 'اختر الشركة...' }, ...companyOptions]} />
          <Input label="رقم البوليصة" value={checkForm.policyId} onChange={(e) => setCheckForm({ ...checkForm, policyId: e.target.value })} placeholder="أدخل معرّف البوليصة" />
          {checkResult && (
            <div className={`rounded-lg border p-4 text-center ${checkResult.eligible ? 'border-emerald-300 bg-emerald-50 text-emerald-700' : 'border-red-300 bg-red-50 text-red-700'}`}>
              {checkResult.eligible ? <CheckCircle className="h-8 w-8 mx-auto mb-2" /> : <XCircle className="h-8 w-8 mx-auto mb-2" />}
              <p className="font-bold text-lg">{checkResult.eligible ? 'مؤهل' : 'غير مؤهل'}</p>
              <p className="text-sm mt-1">{checkResult.message}</p>
            </div>
          )}
          <div className="flex justify-end gap-2 mt-4">
            <Button variant="outline" onClick={() => setCheckOpen(false)}>إلغاء</Button>
            <Button onClick={() => void runCheck()} disabled={checking}>{checking ? 'جارٍ الفحص...' : 'فحص التأهيل'}</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
