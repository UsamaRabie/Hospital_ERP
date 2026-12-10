'use client';
import RowActions from '@/components/shared/RowActions';
import { DATE_LOCALE, NUMBER_LOCALE } from '@/lib/format';

import { useCallback, useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Modal } from '@/components/ui/modal';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import Pagination, { PaginationState } from '@/components/shared/Pagination';
import { accountingApi } from '@/lib/api';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';
import { useAppSelector } from '@/hooks/redux';
import toast from 'react-hot-toast';
import { FileText, PlusCircle, Send, RotateCcw } from 'lucide-react';
import Link from 'next/link';

interface JournalRow {
  _id: string;
  journalNumber: string;
  date: string;
  source: string;
  description: string;
  status: string;
  totalDebit: number;
  totalCredit: number;
  createdBy: { name: string };
  createdAt: string;
}

const statusBadge = (s: string) => {
  const map: Record<string, { label: string; variant: 'default' | 'secondary' | 'destructive' | 'outline' }> = {
    draft: { label: 'مسودة', variant: 'secondary' },
    validated: { label: 'محقق', variant: 'outline' },
    posted: { label: 'مرحّل', variant: 'default' },
    reversed: { label: 'معكوس', variant: 'destructive' },
  };
  const info = map[s] || { label: s, variant: 'secondary' as const };
  return <Badge variant={info.variant}>{info.label}</Badge>;
};

const sourceLabels: Record<string, string> = {
  manual: 'يدوي', invoice: 'فاتورة', payment: 'دفعة', payroll: 'رواتب', adjustment: 'تسوية',
};

const emptyForm = { date: new Date().toISOString().split('T')[0], source: 'manual', description: '', referenceType: '', referenceId: '' };

export default function JournalManager() {
  const user = useAppSelector((s) => s.auth.user);
  const canCreate = hasPermission(user?.permissions, PERMISSIONS.ACCOUNTING_CREATE_JOURNAL);
  const canPost = hasPermission(user?.permissions, PERMISSIONS.ACCOUNTING_POST_JOURNAL);
  const canReverse = hasPermission(user?.permissions, PERMISSIONS.ACCOUNTING_REVERSE_JOURNAL);

  const [rows, setRows] = useState<JournalRow[]>([]);
  const [pageState, setPageState] = useState<PaginationState>({ page: 1, pages: 1, total: 0 });
  const [statusFilter, setStatusFilter] = useState('');
  const [sourceFilter, setSourceFilter] = useState('');
  const [loading, setLoading] = useState(true);

  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [reverseOpen, setReverseOpen] = useState(false);
  const [reverseId, setReverseId] = useState('');
  const [reverseReason, setReverseReason] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await accountingApi.listJournals({
        status: statusFilter || undefined,
        source: sourceFilter || undefined,
        page: pageState.page,
        limit: 15,
      });
      const d = res.data as { journals?: JournalRow[]; pagination?: PaginationState };
      setRows(d.journals || []);
      if (d.pagination) setPageState(d.pagination);
    } catch {
      toast.error('تعذر تحميل القيود اليومية');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, sourceFilter, pageState.page]);

  useEffect(() => { void load(); }, [load]);

  const submitCreate = async () => {
    if (!form.description.trim()) return toast.error('الوصف مطلوب');
    try {
      const res = await accountingApi.createJournal(form as unknown as Record<string, unknown>);
      const journal = res.data as { journal?: { _id: string } };
      toast.success('تم إنشاء القيد');
      setCreateOpen(false);
      setForm(emptyForm);
      void load();
      if (journal?.journal?._id) {
        window.location.href = `/accountant/accounting/journals/${journal.journal._id}`;
      }
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'خطأ';
      toast.error(msg);
    }
  };

  const handlePost = async (id: string) => {
    try {
      await accountingApi.postJournal(id);
      toast.success('تم تحويل القيد');
      void load();
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'خطأ';
      toast.error(msg);
    }
  };

  const openReverse = (id: string) => { setReverseId(id); setReverseReason(''); setReverseOpen(true); };

  const submitReverse = async () => {
    if (!reverseReason.trim()) return toast.error('سبب الإلغاء مطلوب');
    try {
      await accountingApi.reverseJournal(reverseId, reverseReason);
      toast.success('تم عكس القيد');
      setReverseOpen(false);
      void load();
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'خطأ';
      toast.error(msg);
    }
  };

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle className="text-base flex items-center gap-2"><FileText className="h-5 w-5 text-primary" /> القيود اليومية</CardTitle>
        <div className="flex items-center gap-2">
          <Select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="w-36"
            options={[
              { value: '', label: 'جميع الحالات' },
              { value: 'draft', label: 'مسودة' },
              { value: 'validated', label: 'محقق' },
              { value: 'posted', label: 'مرحّل' },
              { value: 'reversed', label: 'معكوس' },
            ]}
          />
          <Select
            value={sourceFilter}
            onChange={(e) => setSourceFilter(e.target.value)}
            className="w-36"
            options={[
              { value: '', label: 'جميع المصادر' },
              { value: 'manual', label: 'يدوي' },
              { value: 'invoice', label: 'فاتورة' },
              { value: 'payment', label: 'دفعة' },
              { value: 'payroll', label: 'رواتب' },
              { value: 'adjustment', label: 'تسوية' },
            ]}
          />
          {canCreate && <Button size="sm" onClick={() => setCreateOpen(true)}><PlusCircle className="h-4 w-4 mr-1" /> قيد جديد</Button>}
        </div>
      </CardHeader>
      <CardContent>
        {loading ? (
          <div className="py-12 text-center text-muted-foreground">جارٍ التحميل...</div>
        ) : rows.length === 0 ? (
          <div className="py-12 text-center text-muted-foreground">لا توجد قيود</div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-muted-foreground">
                    <th className="text-right py-2 px-3 font-medium">رقم القيد</th>
                    <th className="text-right py-2 px-3 font-medium">التاريخ</th>
                    <th className="text-right py-2 px-3 font-medium">المصدر</th>
                    <th className="text-right py-2 px-3 font-medium">الوصف</th>
                    <th className="text-right py-2 px-3 font-medium">المدين</th>
                    <th className="text-right py-2 px-3 font-medium">الدائن</th>
                    <th className="text-right py-2 px-3 font-medium">الحالة</th>
                    <th className="text-right py-2 px-3 font-medium">أنشأه</th>
                    <th className="text-right py-2 px-3 font-medium">إجراءات</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r._id} className="border-b hover:bg-muted/30">
                      <td className="py-2 px-3 font-mono text-xs">{r.journalNumber}</td>
                      <td className="py-2 px-3">{new Date(r.date).toLocaleDateString(DATE_LOCALE)}</td>
                      <td className="py-2 px-3"><Badge variant="outline">{sourceLabels[r.source] || r.source}</Badge></td>
                      <td className="py-2 px-3 max-w-xs truncate">{r.description}</td>
                      <td className="py-2 px-3 font-mono">{r.totalDebit.toLocaleString(NUMBER_LOCALE)}</td>
                      <td className="py-2 px-3 font-mono">{r.totalCredit.toLocaleString(NUMBER_LOCALE)}</td>
                      <td className="py-2 px-3">{statusBadge(r.status)}</td>
                      <td className="py-2 px-3">{r.createdBy?.name}</td>
                      <td className="py-2 px-3"><RowActions>
                          <Link href={`/accountant/accounting/journals/${r._id}`}>
                            <Button variant="ghost" size="sm">عرض</Button>
                          </Link>
                          {r.status === 'draft' && canPost && (
                            <Button variant="ghost" size="sm" onClick={() => handlePost(r._id)}>
                              <Send className="h-3.5 w-3.5" />
                            </Button>
                          )}
                          {r.status === 'posted' && canReverse && (
                            <Button variant="ghost" size="sm" onClick={() => openReverse(r._id)}>
                              <RotateCcw className="h-3.5 w-3.5" />
                            </Button>
                          )}
                        </RowActions>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="mt-4">
              <Pagination {...pageState} onChange={(p) => setPageState((prev) => ({ ...prev, page: p }))} />
            </div>
          </>
        )}
      </CardContent>

      <Modal isOpen={createOpen} onClose={() => setCreateOpen(false)} title="قيد جديد">
        <div className="space-y-4">
          <Input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
          <Select
            value={form.source}
            onChange={(e) => setForm({ ...form, source: e.target.value })}
            options={[
              { value: 'manual', label: 'يدوي' },
              { value: 'invoice', label: 'فاتورة' },
              { value: 'payment', label: 'دفعة' },
              { value: 'payroll', label: 'رواتب' },
              { value: 'adjustment', label: 'تسوية' },
            ]}
          />
          <Input placeholder="الوصف" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setCreateOpen(false)}>إلغاء</Button>
            <Button onClick={submitCreate}>إنشاء</Button>
          </div>
        </div>
      </Modal>

      <Modal isOpen={reverseOpen} onClose={() => setReverseOpen(false)} title="عكس القيد">
        <div className="space-y-4">
          <Input placeholder="سبب العكس" value={reverseReason} onChange={(e) => setReverseReason(e.target.value)} />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setReverseOpen(false)}>إلغاء</Button>
            <Button variant="destructive" onClick={submitReverse}>عكس</Button>
          </div>
        </div>
      </Modal>
    </Card>
  );
}
