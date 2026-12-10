'use client';
import RowActions from '@/components/shared/RowActions';
import { NUMBER_LOCALE } from '@/lib/format';

import { useCallback, useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Modal } from '@/components/ui/modal';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { hrPhase15Api } from '@/lib/api';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';
import { useAppSelector } from '@/hooks/redux';
import toast from 'react-hot-toast';
import { PlusCircle, RotateCcw } from 'lucide-react';

interface AdjustmentRow {
  _id: string;
  type: 'bonus' | 'deduction' | 'correction';
  amount: number;
  label: string;
  reason?: string;
  status: string;
  createdAt: string;
  employee?: { name?: string; employeeCode?: string };
}

const typeLabels: Record<string, string> = {
  bonus: 'مكافأة',
  deduction: 'خصم',
  correction: 'تصحيح',
};

const typeVariant: Record<string, 'default' | 'success' | 'destructive' | 'secondary'> = {
  bonus: 'success',
  deduction: 'destructive',
  correction: 'secondary',
};

interface Props {
  recordId: string;
  employeeName?: string;
  canSeeMoney?: boolean;
}

export default function PayrollAdjustmentsPanel({ recordId, employeeName, canSeeMoney = true }: Props) {
  const user = useAppSelector((s) => s.auth.user);
  const canAdjust = hasPermission(user?.permissions, PERMISSIONS.HR_PAYROLL_ADJUST);

  const [rows, setRows] = useState<AdjustmentRow[]>([]);
  const [loading, setLoading] = useState(true);

  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState({ type: 'bonus', amount: '', label: '', reason: '' });

  const [revertFor, setRevertFor] = useState<AdjustmentRow | null>(null);
  const [revertReason, setRevertReason] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await hrPhase15Api.adjustments({ recordId });
      setRows(((res.data as { items?: AdjustmentRow[] }).items) || []);
    } catch {
      toast.error('تعذر تحميل التسويات');
    } finally {
      setLoading(false);
    }
  }, [recordId]);

  useEffect(() => {
    setRows([]);
    void load();
  }, [load]);

  const submitCreate = async () => {
    const amount = Number(form.amount);
    if (!Number.isFinite(amount) || amount === 0) return toast.error('أدخل مبلغاً غير صفري');
    if (form.label.trim().length < 2) return toast.error('الوصف مطلوب (حرفان على الأقل)');
    if (form.reason.trim().length < 3) return toast.error('السبب مطلوب (٣ أحرف على الأقل)');
    try {
      await hrPhase15Api.createAdjustment({
        payrollRecord: recordId,
        type: form.type,
        amount,
        label: form.label.trim(),
        reason: form.reason.trim(),
      });
      toast.success('تمت إضافة التسوية');
      setCreateOpen(false);
      setForm({ type: 'bonus', amount: '', label: '', reason: '' });
      void load();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(msg || 'تعذر إضافة التسوية');
    }
  };

  const submitRevert = async () => {
    if (!revertFor) return;
    if (revertReason.trim().length < 3) return toast.error('السبب مطلوب (٣ أحرف على الأقل)');
    try {
      await hrPhase15Api.revertAdjustment(revertFor._id, revertReason.trim());
      toast.success('تم التراجع عن التسوية');
      setRevertFor(null);
      setRevertReason('');
      void load();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(msg || 'تعذر التراجع');
    }
  };

  const showMoney = canSeeMoney;

  return (
    <Card className="mt-4">
      <CardHeader className="flex flex-row items-center justify-between space-y-0">
        <CardTitle className="text-base">تسويات سجل {employeeName || ''}</CardTitle>
        {canAdjust && (
          <Button size="sm" onClick={() => setCreateOpen(true)}><PlusCircle className="h-4 w-4 ml-1" /> إضافة تسوية</Button>
        )}
      </CardHeader>
      <CardContent>
        {loading ? (
          <p className="text-sm text-muted-foreground py-3">جارٍ التحميل...</p>
        ) : rows.length === 0 ? (
          <p className="text-sm text-muted-foreground py-3 text-center">لا توجد تسويات على هذا السجل</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-right text-muted-foreground border-b">
                  <th className="py-2 px-3">النوع</th>
                  <th className="py-2 px-3">الوصف</th>
                  {showMoney && <th className="py-2 px-3">المبلغ</th>}
                  <th className="py-2 px-3">الحالة</th>
                  {canAdjust && <th className="py-2 px-3"></th>}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row._id} className="border-b last:border-0 hover:bg-muted/40">
                    <td className="py-2 px-3"><Badge variant={typeVariant[row.type] || 'secondary'}>{typeLabels[row.type] || row.type}</Badge></td>
                    <td className="py-2 px-3">{row.label}<span className="block text-xs text-muted-foreground" title={row.reason}>{row.reason || ''}</span></td>
                    {showMoney && <td className="py-2 px-3 font-medium">{row.amount.toLocaleString(NUMBER_LOCALE)}</td>}
                    <td className="py-2 px-3"><Badge variant={row.status === 'applied' ? 'default' : 'outline'}>{row.status === 'applied' ? 'مطبق' : 'مرجع'}</Badge></td>
                    {canAdjust && (
                      <td className="py-2 px-3"><RowActions>
                        {row.status === 'applied' && (
                          <Button size="sm" variant="outline" onClick={() => { setRevertFor(row); setRevertReason(''); }}>
                            <RotateCcw className="h-3.5 w-3.5 ml-1" /> تراجع
                          </Button>
                        )}
                      </RowActions></td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>

      <Modal isOpen={createOpen} onClose={() => setCreateOpen(false)} title={`تسوية - ${employeeName || ''}`}>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Select
            label="النوع *"
            value={form.type}
            onChange={(e) => setForm({ ...form, type: e.target.value })}
            options={[
              { value: 'bonus', label: 'مكافأة (+)' },
              { value: 'deduction', label: 'خصم (-)' },
              { value: 'correction', label: 'تصحيح (±)' },
            ]}
          />
          <Input label="المبلغ *" type="number" step="0.01" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
          <Input label="الوصف *" className="sm:col-span-2" value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} placeholder="وصف التسوية..." />
          <Input label="السبب *" className="sm:col-span-2" value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} placeholder="سبب التسوية..." />
        </div>
        <div className="flex justify-end gap-2 mt-4">
          <Button variant="outline" onClick={() => setCreateOpen(false)}>إلغاء</Button>
          <Button onClick={() => void submitCreate()}>إضافة</Button>
        </div>
      </Modal>

      <Modal isOpen={!!revertFor} onClose={() => setRevertFor(null)} title="التراجع عن التسوية" size="sm">
        <Input label="سبب التراجع *" value={revertReason} onChange={(e) => setRevertReason(e.target.value)} placeholder="لماذا يتم التراجع؟..." />
        <div className="flex justify-end gap-2 mt-4">
          <Button variant="outline" onClick={() => setRevertFor(null)}>إلغاء</Button>
          <Button onClick={() => void submitRevert()}>تأكيد</Button>
        </div>
      </Modal>
    </Card>
  );
}
