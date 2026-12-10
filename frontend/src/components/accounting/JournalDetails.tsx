'use client';
import { DATE_LOCALE, NUMBER_LOCALE } from '@/lib/format';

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
import { FileText, Send, RotateCcw, CheckCircle, PlusCircle } from 'lucide-react';

interface JournalLine {
  _id: string;
  account: { _id: string; code: string; name: string; nameAr?: string };
  description: string;
  debit: number;
  credit: number;
}

interface JournalDetail {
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
  lines: JournalLine[];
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

interface Props {
  journalId: string;
}

export default function JournalDetails({ journalId }: Props) {
  const user = useAppSelector((s) => s.auth.user);
  const canPost = hasPermission(user?.permissions, PERMISSIONS.ACCOUNTING_POST_JOURNAL);
  const canReverse = hasPermission(user?.permissions, PERMISSIONS.ACCOUNTING_REVERSE_JOURNAL);
  const canCreateLine = hasPermission(user?.permissions, PERMISSIONS.ACCOUNTING_CREATE_JOURNAL);

  const [journal, setJournal] = useState<JournalDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [accounts, setAccounts] = useState<Array<{ _id: string; code: string; name: string; nameAr?: string }>>([]);

  const [lineOpen, setLineOpen] = useState(false);
  const [lineForm, setLineForm] = useState({ accountId: '', description: '', debit: '0', credit: '0' });

  const [reverseOpen, setReverseOpen] = useState(false);
  const [reverseReason, setReverseReason] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [jRes, aRes] = await Promise.all([
        accountingApi.getJournal(journalId),
        accountingApi.listAccounts({ isActive: true, limit: 500 }),
      ]);
      setJournal((jRes.data as { journal: JournalDetail }).journal);
      setAccounts((aRes.data as { accounts: Array<{ _id: string; code: string; name: string; nameAr?: string }> }).accounts || []);
    } catch {
      toast.error('تعذر تحميل القيد');
    } finally {
      setLoading(false);
    }
  }, [journalId]);

  useEffect(() => { void load(); }, [load]);

  const handleValidate = async () => {
    try {
      await accountingApi.validateJournal(journalId);
      toast.success('تم التحقق من القيد');
      void load();
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'خطأ';
      toast.error(msg);
    }
  };

  const handlePost = async () => {
    try {
      await accountingApi.postJournal(journalId);
      toast.success('تم تحويل القيد');
      void load();
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'خطأ';
      toast.error(msg);
    }
  };

  const openReverse = () => { setReverseReason(''); setReverseOpen(true); };

  const submitReverse = async () => {
    if (!reverseReason.trim()) return toast.error('سبب العكس مطلوب');
    try {
      await accountingApi.reverseJournal(journalId, reverseReason);
      toast.success('تم عكس القيد');
      setReverseOpen(false);
      void load();
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'خطأ';
      toast.error(msg);
    }
  };

  const submitLine = async () => {
    if (!lineForm.accountId) return toast.error('اختر الحساب');
    const debit = parseFloat(lineForm.debit) || 0;
    const credit = parseFloat(lineForm.credit) || 0;
    if (debit === 0 && credit === 0) return toast.error('أدخل مبلغا');
    if (debit > 0 && credit > 0) return toast.error('لا يمكن أن يكون مدين ودائن معاً');
    try {
      await accountingApi.addJournalLine(journalId, {
        accountId: lineForm.accountId,
        description: lineForm.description,
        debit,
        credit,
      } as unknown as Record<string, unknown>);
      toast.success('تمت إضافة السطر');
      setLineOpen(false);
      setLineForm({ accountId: '', description: '', debit: '0', credit: '0' });
      void load();
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'خطأ';
      toast.error(msg);
    }
  };

  if (loading) return <div className="py-12 text-center text-muted-foreground">جارٍ التحميل...</div>;
  if (!journal) return <div className="py-12 text-center text-muted-foreground">القيد غير موجود</div>;

  const isDraft = journal.status === 'draft';

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="text-base flex items-center gap-2">
            <FileText className="h-5 w-5 text-primary" /> قيد رقم {journal.journalNumber}
          </CardTitle>
          <div className="flex items-center gap-2">
            {statusBadge(journal.status)}
            {isDraft && canCreateLine && (
              <Button size="sm" onClick={() => setLineOpen(true)}><PlusCircle className="h-4 w-4 mr-1" /> سطر جديد</Button>
            )}
            {isDraft && canPost && (
              <Button size="sm" onClick={handleValidate}><CheckCircle className="h-4 w-4 mr-1" /> تحقق</Button>
            )}
            {(journal.status === 'validated' || isDraft) && canPost && (
              <Button size="sm" onClick={handlePost}><Send className="h-4 w-4 mr-1" /> تحويل</Button>
            )}
            {journal.status === 'posted' && canReverse && (
              <Button size="sm" variant="destructive" onClick={openReverse}><RotateCcw className="h-4 w-4 mr-1" /> عكس</Button>
            )}
          </div>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
            <div><span className="text-muted-foreground">التاريخ: </span><span className="font-medium">{new Date(journal.date).toLocaleDateString(DATE_LOCALE)}</span></div>
            <div><span className="text-muted-foreground">المصدر: </span><span className="font-medium">{journal.source}</span></div>
            <div><span className="text-muted-foreground">أنشأه: </span><span className="font-medium">{journal.createdBy?.name}</span></div>
            <div><span className="text-muted-foreground">الوصف: </span><span className="font-medium">{journal.description}</span></div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-base">الأطراف المحاسبية</CardTitle></CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-muted-foreground">
                  <th className="text-right py-2 px-3 font-medium">الحساب</th>
                  <th className="text-right py-2 px-3 font-medium">الوصف</th>
                  <th className="text-right py-2 px-3 font-medium">مدين</th>
                  <th className="text-right py-2 px-3 font-medium">دائن</th>
                </tr>
              </thead>
              <tbody>
                {journal.lines.map((l) => (
                  <tr key={l._id} className="border-b hover:bg-muted/30">
                    <td className="py-2 px-3">
                      <span className="font-mono text-xs text-muted-foreground">{l.account.code}</span>
                      <span className="mr-2">{l.account.nameAr || l.account.name}</span>
                    </td>
                    <td className="py-2 px-3">{l.description}</td>
                    <td className="py-2 px-3 font-mono">{l.debit > 0 ? l.debit.toLocaleString(NUMBER_LOCALE) : '-'}</td>
                    <td className="py-2 px-3 font-mono">{l.credit > 0 ? l.credit.toLocaleString(NUMBER_LOCALE) : '-'}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t font-bold">
                  <td colSpan={2} className="py-2 px-3 text-left">الإجمالي</td>
                  <td className="py-2 px-3 font-mono">{journal.totalDebit.toLocaleString(NUMBER_LOCALE)}</td>
                  <td className="py-2 px-3 font-mono">{journal.totalCredit.toLocaleString(NUMBER_LOCALE)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </CardContent>
      </Card>

      <Modal isOpen={lineOpen} onClose={() => setLineOpen(false)} title="إضافة سطر">
        <div className="space-y-4">
          <Select
            value={lineForm.accountId}
            onChange={(e) => setLineForm({ ...lineForm, accountId: e.target.value })}
            placeholder="اختر الحساب"
            options={accounts.map((a) => ({ value: a._id, label: `${a.code} - ${a.nameAr || a.name}` }))}
          />
          <Input placeholder="الوصف" value={lineForm.description} onChange={(e) => setLineForm({ ...lineForm, description: e.target.value })} />
          <div className="grid grid-cols-2 gap-4">
            <Input type="number" placeholder="مدين" value={lineForm.debit} onChange={(e) => setLineForm({ ...lineForm, debit: e.target.value })} />
            <Input type="number" placeholder="دائن" value={lineForm.credit} onChange={(e) => setLineForm({ ...lineForm, credit: e.target.value })} />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setLineOpen(false)}>إلغاء</Button>
            <Button onClick={submitLine}>إضافة</Button>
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
    </div>
  );
}
