'use client';

import { useCallback, useEffect, useState } from 'react';
import { DashboardLayout } from '@/components/shared/DashboardLayout';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Modal } from '@/components/ui/modal';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { employeeApi, hospitalApi } from '@/lib/api';
import { useAppSelector } from '@/hooks/redux';
import { hasAnyPermission, PERMISSIONS } from '@/lib/permissions';
import { formatPrice } from '@/lib/utils';
import toast from 'react-hot-toast';
import { Landmark, PlusCircle, Banknote } from 'lucide-react';

const MONTHS = ['يناير', 'فبراير', 'مارس', 'إبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];

export default function SalariesPage() {
  const user = useAppSelector((s) => s.auth.user);
  const canManage = hasAnyPermission(user?.permissions, [PERMISSIONS.SALARIES_MANAGE]);

  const now = new Date();
  const [salaries, setSalaries] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [year, setYear] = useState(now.getFullYear());
  const [createOpen, setCreateOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [employees, setEmployees] = useState<any[]>([]);
  const [form, setForm] = useState({ employeeId: '', baseAmount: '', bonuses: '0', deductions: '0', notes: '' });

  const load = useCallback(() => {
    setLoading(true);
    employeeApi.getSalaries({ month, year })
      .then((res) => setSalaries(res.data.salaries || []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [month, year]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    employeeApi.getAll({ limit: 100 })
      .then((res) => setEmployees(res.data.employees || []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!createOpen || form.employeeId) return;
    const emp = employees.find((e) => e._id === form.employeeId);
    if (emp?.salary) setForm((f) => ({ ...f, baseAmount: String(emp.salary) }));
  }, [form.employeeId, createOpen, employees]);

  const submitCreate = async () => {
    if (!form.employeeId || !form.baseAmount) {
      toast.error('اختر الموظف وأدخل الراتب');
      return;
    }
    setSaving(true);
    try {
      await employeeApi.upsertSalary({
        employeeId: form.employeeId,
        month,
        year,
        baseAmount: Number(form.baseAmount),
        bonuses: Number(form.bonuses) || 0,
        deductions: Number(form.deductions) || 0,
        notes: form.notes || undefined,
      });
      toast.success('تم حفظ سجل الراتب');
      setCreateOpen(false);
      setForm({ employeeId: '', baseAmount: '', bonuses: '0', deductions: '0', notes: '' });
      load();
    } catch { /* handled */ } finally {
      setSaving(false);
    }
  };

  const markPaid = async (salary: any) => {
    try {
      await employeeApi.markSalaryPaid(salary._id, 'cash');
      toast.success('تم تسجيل الدفع');
      load();
    } catch { /* handled */ }
  };

  return (
    <DashboardLayout allowedRoles={['accountant', 'hospital_admin']}>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold flex items-center gap-2"><Landmark className="h-6 w-6 text-primary" /> رواتب الموظفين</h1>
            <p className="text-muted-foreground mt-1 text-sm">إعداد وصرف الرواتب الشهرية</p>
          </div>
          {canManage && <Button onClick={() => setCreateOpen(true)}><PlusCircle className="h-4 w-4 ml-1" /> راتب جديد</Button>}
        </div>

        <div className="flex gap-3">
          <div className="w-40">
            <Select
              value={String(month)}
              onChange={(e: any) => setMonth(Number(e.target.value))}
              options={MONTHS.map((m, i) => ({ value: String(i + 1), label: m }))}
            />
          </div>
          <div className="w-28">
            <Select
              value={String(year)}
              onChange={(e: any) => setYear(Number(e.target.value))}
              options={[now.getFullYear(), now.getFullYear() - 1].map((y) => ({ value: String(y), label: String(y) }))}
            />
          </div>
        </div>

        {loading ? (
          <Card><CardContent className="p-10 text-center"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto" /></CardContent></Card>
        ) : salaries.length === 0 ? (
          <Card><CardContent className="p-10 text-center text-muted-foreground">لا توجد رواتب مسجلة لهذا الشهر</CardContent></Card>
        ) : (
          <Card>
            <CardContent className="p-0">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-muted-foreground">
                    <th className="p-3 text-right font-medium">الموظف</th>
                    <th className="p-3 text-right font-medium">الأساسي</th>
                    <th className="p-3 text-right font-medium">حوافز</th>
                    <th className="p-3 text-right font-medium">خصومات</th>
                    <th className="p-3 text-right font-medium">الصافي</th>
                    <th className="p-3 text-right font-medium">الحالة</th>
                    <th className="p-3"></th>
                  </tr>
                </thead>
                <tbody>
                  {salaries.map((s: any) => (
                    <tr key={s._id} className="border-b last:border-0 hover:bg-muted/40">
                      <td className="p-3 font-medium">{(s.employee as any)?.name}</td>
                      <td className="p-3">{formatPrice(s.baseAmount)}</td>
                      <td className="p-3 text-green-600">+{formatPrice(s.bonuses)}</td>
                      <td className="p-3 text-red-500">-{formatPrice(s.deductions)}</td>
                      <td className="p-3 font-bold">{formatPrice(s.netAmount)}</td>
                      <td className="p-3">
                        <Badge variant={s.paymentStatus === 'paid' ? 'default' : 'outline'}>
                          {s.paymentStatus === 'paid' ? 'مدفوع' : 'غير مدفوع'}
                        </Badge>
                      </td>
                      <td className="p-3">
                        {canManage && s.paymentStatus === 'unpaid' && (
                          <Button size="sm" onClick={() => markPaid(s)}><Banknote className="h-4 w-4 ml-1" /> صرف</Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>
        )}

        <Modal isOpen={createOpen} onClose={() => setCreateOpen(false)} title={`راتب ${MONTHS[month - 1]} ${year}`}>
          <div className="space-y-3">
            <Select
              label="الموظف *"
              value={form.employeeId}
              onChange={(e: any) => setForm({ ...form, employeeId: e.target.value })}
              placeholder="اختر الموظف"
              options={employees.map((e) => ({ value: e._id, label: `${e.name} — ${e.position}` }))}
            />
            <Input label="الراتب الأساسي *" type="number" value={form.baseAmount} onChange={(e: any) => setForm({ ...form, baseAmount: e.target.value })} />
            <div className="grid grid-cols-2 gap-3">
              <Input label="حوافز" type="number" value={form.bonuses} onChange={(e: any) => setForm({ ...form, bonuses: e.target.value })} />
              <Input label="خصومات" type="number" value={form.deductions} onChange={(e: any) => setForm({ ...form, deductions: e.target.value })} />
            </div>
            <Input label="ملاحظات (اختياري)" value={form.notes} onChange={(e: any) => setForm({ ...form, notes: e.target.value })} />
            <div className="flex gap-2 justify-end pt-2">
              <Button variant="outline" onClick={() => setCreateOpen(false)}>إلغاء</Button>
              <Button loading={saving} onClick={submitCreate}>حفظ</Button>
            </div>
          </div>
        </Modal>
      </div>
    </DashboardLayout>
  );
}
