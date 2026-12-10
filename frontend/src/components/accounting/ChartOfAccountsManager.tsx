'use client';
import { NUMBER_LOCALE } from '@/lib/format';

import { useCallback, useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Modal } from '@/components/ui/modal';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { accountingApi } from '@/lib/api';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';
import { useAppSelector } from '@/hooks/redux';
import toast from 'react-hot-toast';
import { BookOpen, PlusCircle, ChevronRight, ChevronDown, Edit, ToggleLeft, ToggleRight } from 'lucide-react';

interface Account {
  _id: string;
  code: string;
  name: string;
  nameAr?: string;
  type: 'asset' | 'liability' | 'equity' | 'revenue' | 'expense';
  subType?: string;
  parentId?: string;
  isActive: boolean;
  balance: number;
  children?: Account[];
}

const typeLabels: Record<string, string> = {
  asset: 'أصول', liability: 'خصوم', equity: 'حقوق ملكية', revenue: 'إيرادات', expense: 'مصروفات',
};
const typeBadge: Record<string, 'default' | 'secondary' | 'destructive' | 'outline'> = {
  asset: 'default', liability: 'destructive', equity: 'outline', revenue: 'default', expense: 'secondary',
};

const emptyForm = { code: '', name: '', nameAr: '', type: 'asset', subType: '', parentId: '' };

export default function ChartOfAccountsManager() {
  const user = useAppSelector((s) => s.auth.user);
  const canManage = hasPermission(user?.permissions, PERMISSIONS.ACCOUNTING_MANAGE_ACCOUNTS);

  const [accounts, setAccounts] = useState<Account[]>([]);
  const [flatAccounts, setFlatAccounts] = useState<Account[]>([]);
  const [loading, setLoading] = useState(true);
  const [typeFilter, setTypeFilter] = useState('');
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Account | null>(null);
  const [form, setForm] = useState(emptyForm);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [hRes, fRes] = await Promise.all([
        accountingApi.getAccountHierarchy(),
        accountingApi.listAccounts({ type: typeFilter || undefined, limit: 500 }),
      ]);
      setAccounts((hRes.data as { accounts: Account[] }).accounts || []);
      setFlatAccounts((fRes.data as { accounts: Account[] }).accounts || []);
    } catch {
      toast.error('تعذر تحميل دليل الحسابات');
    } finally {
      setLoading(false);
    }
  }, [typeFilter]);

  useEffect(() => { void load(); }, [load]);

  const toggleExpand = (id: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  const openCreate = (parentId?: string) => {
    setEditing(null);
    setForm({ ...emptyForm, parentId: parentId || '' });
    setFormOpen(true);
  };

  const openEdit = (a: Account) => {
    setEditing(a);
    setForm({ code: a.code, name: a.name, nameAr: a.nameAr || '', type: a.type, subType: a.subType || '', parentId: a.parentId || '' });
    setFormOpen(true);
  };

  const submitForm = async () => {
    if (!form.code.trim()) return toast.error('كود الحساب مطلوب');
    if (!form.name.trim()) return toast.error('اسم الحساب مطلوب');
    try {
      if (editing) {
        await accountingApi.updateAccount(editing._id, form as unknown as Record<string, unknown>);
        toast.success('تم تحديث الحساب');
      } else {
        await accountingApi.createAccount(form as unknown as Record<string, unknown>);
        toast.success('تم إنشاء الحساب');
      }
      setFormOpen(false);
      void load();
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'خطأ';
      toast.error(msg);
    }
  };

  const toggleActive = async (a: Account) => {
    try {
      await accountingApi.toggleAccountActive(a._id, !a.isActive);
      toast.success(a.isActive ? 'تم تعطيل الحساب' : 'تفعيل الحساب');
      void load();
    } catch {
      toast.error('تعذر تغيير حالة الحساب');
    }
  };

  const renderTree = (nodes: Account[], depth = 0) =>
    nodes.map((a) => (
      <div key={a._id}>
        <div
          className={`flex items-center gap-2 px-3 py-2 rounded-lg hover:bg-muted/40 transition-colors ${!a.isActive ? 'opacity-50' : ''}`}
          style={{ paddingRight: `${12 + depth * 24}px` }}
        >
          {a.children && a.children.length > 0 && (
            <button onClick={() => toggleExpand(a._id)} className="text-muted-foreground hover:text-foreground">
              {expanded.has(a._id) ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
            </button>
          )}
          {!a.children || a.children.length === 0 ? <span className="w-4" /> : null}
          <span className="text-xs font-mono text-muted-foreground w-20">{a.code}</span>
          <span className="flex-1 text-sm font-medium">{a.nameAr || a.name}</span>
          <Badge variant={typeBadge[a.type]}>{typeLabels[a.type]}</Badge>
          <span className="text-sm font-mono w-28 text-left">{a.balance.toLocaleString(NUMBER_LOCALE)}</span>
          {canManage && (
            <div className="flex items-center gap-1">
              <Button variant="ghost" size="sm" onClick={() => openEdit(a)}><Edit className="h-3.5 w-3.5" /></Button>
              <Button variant="ghost" size="sm" onClick={() => openCreate(a._id)}><PlusCircle className="h-3.5 w-3.5" /></Button>
              <Button variant="ghost" size="sm" onClick={() => toggleActive(a)}>
                {a.isActive ? <ToggleRight className="h-4 w-4 text-emerald-500" /> : <ToggleLeft className="h-4 w-4 text-muted-foreground" />}
              </Button>
            </div>
          )}
        </div>
        {expanded.has(a._id) && a.children && renderTree(a.children, depth + 1)}
      </div>
    ));

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle className="text-base flex items-center gap-2"><BookOpen className="h-5 w-5 text-primary" /> دليل الحسابات</CardTitle>
        <div className="flex items-center gap-2">
          <Select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            options={[
              { value: '', label: 'جميع الأنواع' },
              { value: 'asset', label: 'أصول' },
              { value: 'liability', label: 'خصوم' },
              { value: 'equity', label: 'حقوق ملكية' },
              { value: 'revenue', label: 'إيرادات' },
              { value: 'expense', label: 'مصروفات' },
            ]}
            className="w-40"
          />
          {canManage && <Button size="sm" onClick={() => openCreate()}><PlusCircle className="h-4 w-4 mr-1" /> حساب جديد</Button>}
        </div>
      </CardHeader>
      <CardContent>
        {loading ? (
          <div className="py-12 text-center text-muted-foreground">جارٍ التحميل...</div>
        ) : accounts.length === 0 ? (
          <div className="py-12 text-center text-muted-foreground">لا توجد حسابات</div>
        ) : (
          <div className="border rounded-lg divide-y">{renderTree(accounts)}</div>
        )}
      </CardContent>

      <Modal isOpen={formOpen} onClose={() => setFormOpen(false)} title={editing ? 'تعديل الحساب' : 'حساب جديد'}>
        <div className="space-y-4">
          <Input placeholder="كود الحساب" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} />
          <Input placeholder="اسم الحساب (إنجليزي)" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <Input placeholder="اسم الحساب (عربي)" value={form.nameAr} onChange={(e) => setForm({ ...form, nameAr: e.target.value })} />
           <Select
            value={form.type}
            onChange={(e) => setForm({ ...form, type: e.target.value })}
            options={[
              { value: 'asset', label: 'أصول' },
              { value: 'liability', label: 'خصوم' },
              { value: 'equity', label: 'حقوق ملكية' },
              { value: 'revenue', label: 'إيرادات' },
              { value: 'expense', label: 'مصروفات' },
            ]}
          />
          <Input placeholder="النوع الفرعي (اختياري)" value={form.subType} onChange={(e) => setForm({ ...form, subType: e.target.value })} />
          {!editing && (
            <Select
              value={form.parentId}
              onChange={(e) => setForm({ ...form, parentId: e.target.value })}
              placeholder="حساب رئيسي (بدون أب)"
              options={flatAccounts
                .filter((a) => a.isActive)
                .map((a) => ({ value: a._id, label: `${a.code} - ${a.nameAr || a.name}` }))}
            />
          )}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setFormOpen(false)}>إلغاء</Button>
            <Button onClick={submitForm}>{editing ? 'تحديث' : 'إنشاء'}</Button>
          </div>
        </div>
      </Modal>
    </Card>
  );
}
