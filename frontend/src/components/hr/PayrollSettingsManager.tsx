'use client';

import { useCallback, useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';
import { useAppSelector } from '@/hooks/redux';
import { hrPhase15Api } from '@/lib/api';
import toast from 'react-hot-toast';
import { Settings2 } from 'lucide-react';

interface SettingsForm {
  expectedWorkingDays: string;
  absenceDeductionEnabled: boolean;
  unpaidLeaveDeductionEnabled: boolean;
  lateDeductionPerOccurrence: string;
  overtimeRate: string;
  overtimeEnabled: boolean;
  advanceRecoveryEnabled: boolean;
  currency: string;
}

const emptyForm: SettingsForm = {
  expectedWorkingDays: '30',
  absenceDeductionEnabled: true,
  unpaidLeaveDeductionEnabled: true,
  lateDeductionPerOccurrence: '',
  overtimeRate: '1.25',
  overtimeEnabled: true,
  advanceRecoveryEnabled: true,
  currency: 'SAR',
};

function Toggle({ label, checked, onChange, disabled }: { label: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <label className="flex items-center justify-between gap-3 rounded-lg border p-3 cursor-pointer select-none">
      <span className="text-sm font-medium">{label}</span>
      <button
        type="button"
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${checked ? 'bg-primary' : 'bg-input'} ${disabled ? 'opacity-50 cursor-not-allowed' : ''}`}
      >
        <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${checked ? 'translate-x-5' : 'translate-x-1'}`} />
      </button>
    </label>
  );
}

export default function PayrollSettingsManager() {
  const user = useAppSelector((s) => s.auth.user);
  const canView = hasPermission(user?.permissions, PERMISSIONS.HR_PAYROLL_SETTINGS_VIEW);
  const canManage = hasPermission(user?.permissions, PERMISSIONS.HR_PAYROLL_SETTINGS_MANAGE);

  const [form, setForm] = useState<SettingsForm>(emptyForm);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await hrPhase15Api.payrollSettings();
      const s = (res.data as { settings?: Record<string, unknown> }).settings || {};
      setForm({
        expectedWorkingDays: String(s.expectedWorkingDays ?? '30'),
        absenceDeductionEnabled: Boolean(s.absenceDeductionEnabled ?? true),
        unpaidLeaveDeductionEnabled: Boolean(s.unpaidLeaveDeductionEnabled ?? true),
        lateDeductionPerOccurrence: s.lateDeductionPerOccurrence == null ? '' : String(s.lateDeductionPerOccurrence),
        overtimeRate: String(s.overtimeRate ?? '1.25'),
        overtimeEnabled: Boolean(s.overtimeEnabled ?? true),
        advanceRecoveryEnabled: Boolean(s.advanceRecoveryEnabled ?? true),
        currency: String(s.currency ?? 'SAR'),
      });
    } catch {
      toast.error('تعذر تحميل إعدادات الرواتب');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (canView) void load();
  }, [canView, load]);

  const save = async () => {
    setSaving(true);
    try {
      await hrPhase15Api.updatePayrollSettings({
        expectedWorkingDays: Math.round(Number(form.expectedWorkingDays)),
        absenceDeductionEnabled: form.absenceDeductionEnabled,
        unpaidLeaveDeductionEnabled: form.unpaidLeaveDeductionEnabled,
        lateDeductionPerOccurrence: form.lateDeductionPerOccurrence === '' ? null : Number(form.lateDeductionPerOccurrence),
        overtimeRate: Number(form.overtimeRate),
        overtimeEnabled: form.overtimeEnabled,
        advanceRecoveryEnabled: form.advanceRecoveryEnabled,
        currency: form.currency.trim() || 'SAR',
      });
      toast.success('تم حفظ إعدادات الرواتب');
      void load();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(msg || 'تعذر حفظ الإعدادات');
    } finally {
      setSaving(false);
    }
  };

  if (!canView) {
    return <p className="text-sm text-muted-foreground py-6 text-center">ليست لديك صلاحية للاطلاع على إعدادات الرواتب</p>;
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg"><Settings2 className="h-5 w-5 text-primary" /> إعدادات الرواتب</CardTitle>
        </CardHeader>
        <CardContent>
          {loading ? (
            <p className="text-sm text-muted-foreground py-4">جارٍ التحميل...</p>
          ) : (
            <div className="space-y-4 max-w-2xl">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Input
                  label="أيام العمل الافتراضية *"
                  type="number"
                  min={1}
                  max={31}
                  value={form.expectedWorkingDays}
                  disabled={!canManage}
                  onChange={(e) => setForm({ ...form, expectedWorkingDays: e.target.value })}
                />
                <Input
                  label="خصم التأخير (لكل مرة، فارغ = لا يوجد)"
                  type="number"
                  min={0}
                  step="0.01"
                  value={form.lateDeductionPerOccurrence}
                  disabled={!canManage}
                  onChange={(e) => setForm({ ...form, lateDeductionPerOccurrence: e.target.value })}
                />
                <Input
                  label="معدل العمل الإضافي *"
                  type="number"
                  min={0.5}
                  max={5}
                  step="0.01"
                  value={form.overtimeRate}
                  disabled={!canManage}
                  onChange={(e) => setForm({ ...form, overtimeRate: e.target.value })}
                />
                <Input
                  label="العملة"
                  value={form.currency}
                  disabled={!canManage}
                  onChange={(e) => setForm({ ...form, currency: e.target.value })}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Toggle label="خصم الغياب" checked={form.absenceDeductionEnabled} disabled={!canManage} onChange={(v) => setForm({ ...form, absenceDeductionEnabled: v })} />
                <Toggle label="خصم الإجازة غير المدفوعة" checked={form.unpaidLeaveDeductionEnabled} disabled={!canManage} onChange={(v) => setForm({ ...form, unpaidLeaveDeductionEnabled: v })} />
                <Toggle label="تفعيل العمل الإضافي" checked={form.overtimeEnabled} disabled={!canManage} onChange={(v) => setForm({ ...form, overtimeEnabled: v })} />
                <Toggle label="خصم السلف تلقائياً" checked={form.advanceRecoveryEnabled} disabled={!canManage} onChange={(v) => setForm({ ...form, advanceRecoveryEnabled: v })} />
              </div>

              {canManage && (
                <div className="flex justify-end">
                  <Button onClick={() => void save()} loading={saving}>حفظ الإعدادات</Button>
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
