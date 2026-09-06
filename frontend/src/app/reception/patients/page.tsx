'use client';

import { useCallback, useEffect, useState } from 'react';
import { DashboardLayout } from '@/components/shared/DashboardLayout';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Modal } from '@/components/ui/modal';
import { patientsAdminApi } from '@/lib/api';
import toast from 'react-hot-toast';
import { Search, UserPlus, Phone } from 'lucide-react';

interface PatientRow {
  _id: string;
  mrn?: string;
  nationalId?: string;
  user: any;
  createdAt: string;
}

export default function ReceptionPatientsPage() {
  const [patients, setPatients] = useState<PatientRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ name: '', phone: '', email: '', nationalId: '', gender: '', bloodGroup: '', notes: '' });

  const load = useCallback(() => {
    setLoading(true);
    patientsAdminApi.search(query || undefined, page, 20)
      .then((res) => {
        setPatients(res.data.patients || []);
        setTotal(res.data.pagination?.total || 0);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [query, page]);

  useEffect(() => { load(); }, [load]);

  const submitCreate = async () => {
    if (!form.name.trim() || !form.phone.trim()) {
      toast.error('Ø§Ù„Ø§Ø³Ù… ÙˆØ±Ù‚Ù… Ø§Ù„Ù‡Ø§ØªÙ Ù…Ø·Ù„ÙˆØ¨Ø§Ù†');
      return;
    }
    setSaving(true);
    try {
      await patientsAdminApi.create(form);
      toast.success('ØªÙ… Ø¥Ù†Ø´Ø§Ø¡ Ù…Ù„Ù Ø§Ù„Ù…Ø±ÙŠØ¶');
      setCreateOpen(false);
      setForm({ name: '', phone: '', email: '', nationalId: '', gender: '', bloodGroup: '', notes: '' });
      load();
    } catch { /* handled */ } finally {
      setSaving(false);
    }
  };

  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'receptionist', 'nurse']}>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold">Ù…Ù„ÙØ§Øª Ø§Ù„Ù…Ø±Ø¶Ù‰</h1>
            <p className="text-muted-foreground mt-1 text-sm">{total} Ù…Ø±ÙŠØ¶ Ù…Ø³Ø¬Ù„</p>
          </div>
          <Button onClick={() => setCreateOpen(true)}><UserPlus className="h-4 w-4 ml-1" /> ØªØ³Ø¬ÙŠÙ„ Ù…Ø±ÙŠØ¶</Button>
        </div>

        <div className="relative max-w-md">
          <Search className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <input
            placeholder="Ø¨Ø­Ø« Ø¨Ø§Ù„Ø§Ø³Ù…ØŒ Ø§Ù„Ù‡Ø§ØªÙØŒ Ø±Ù‚Ù… Ø§Ù„Ù…Ù„Ù..."
            value={query}
            onChange={(e) => { setPage(1); setQuery(e.target.value); }}
            className="w-full h-10 pr-10 rounded-lg border border-input bg-background px-3 text-sm"
          />
        </div>

        {loading ? (
          <Card><CardContent className="p-10 text-center"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto" /></CardContent></Card>
        ) : patients.length === 0 ? (
          <Card><CardContent className="p-10 text-center text-muted-foreground">Ù„Ø§ ØªÙˆØ¬Ø¯ Ù†ØªØ§Ø¦Ø¬</CardContent></Card>
        ) : (
          <Card>
            <CardContent className="p-0">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-muted-foreground">
                    <th className="p-3 text-right font-medium">Ø§Ù„Ù…Ø±ÙŠØ¶</th>
                    <th className="p-3 text-right font-medium">Ø§Ù„Ù‡Ø§ØªÙ</th>
                    <th className="p-3 text-right font-medium">Ø±Ù‚Ù… Ø§Ù„Ù…Ù„Ù</th>
                    <th className="p-3 text-right font-medium">ØªØ§Ø±ÙŠØ® Ø§Ù„ØªØ³Ø¬ÙŠÙ„</th>
                  </tr>
                </thead>
                <tbody>
                  {patients.map((p) => (
                    <tr key={p._id} className="border-b last:border-0 hover:bg-muted/40">
                      <td className="p-3 font-medium">{(p.user as any)?.name}</td>
                      <td className="p-3" dir="ltr"><span className="inline-flex items-center gap-1"><Phone className="h-3 w-3" />{(p.user as any)?.phone || 'â€”'}</span></td>
                      <td className="p-3" dir="ltr">{p.mrn || 'â€”'}</td>
                      <td className="p-3 text-muted-foreground">{new Date(p.createdAt).toLocaleDateString('ar-EG')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>
        )}

        {total > 20 && (
          <div className="flex justify-center gap-2">
            <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>Ø§Ù„Ø³Ø§Ø¨Ù‚</Button>
            <span className="text-sm self-center px-2">{page} / {Math.ceil(total / 20)}</span>
            <Button size="sm" variant="outline" disabled={page >= Math.ceil(total / 20)} onClick={() => setPage(page + 1)}>Ø§Ù„ØªØ§Ù„ÙŠ</Button>
          </div>
        )}

        <Modal isOpen={createOpen} onClose={() => setCreateOpen(false)} title="ØªØ³Ø¬ÙŠÙ„ Ù…Ø±ÙŠØ¶ Ø¬Ø¯ÙŠØ¯">
          <div className="space-y-3 max-h-[70vh] overflow-y-auto pl-1">
            <Input label="Ø§Ù„Ø§Ø³Ù… Ø§Ù„ÙƒØ§Ù…Ù„ *" value={form.name} onChange={(e: any) => setForm({ ...form, name: e.target.value })} />
            <Input label="Ø±Ù‚Ù… Ø§Ù„Ù‡Ø§ØªÙ *" dir="ltr" value={form.phone} onChange={(e: any) => setForm({ ...form, phone: e.target.value })} />
            <Input label="Ø§Ù„Ø¨Ø±ÙŠØ¯ Ø§Ù„Ø¥Ù„ÙƒØªØ±ÙˆÙ†ÙŠ (Ø§Ø®ØªÙŠØ§Ø±ÙŠ)" type="email" dir="ltr" value={form.email} onChange={(e: any) => setForm({ ...form, email: e.target.value })} />
            <Input label="Ø§Ù„Ø±Ù‚Ù… Ø§Ù„Ù‚ÙˆÙ…ÙŠ (Ø§Ø®ØªÙŠØ§Ø±ÙŠ)" dir="ltr" value={form.nationalId} onChange={(e: any) => setForm({ ...form, nationalId: e.target.value })} />
            <Input label="ÙØµÙŠÙ„Ø© Ø§Ù„Ø¯Ù… (Ø§Ø®ØªÙŠØ§Ø±ÙŠ)" value={form.bloodGroup} onChange={(e: any) => setForm({ ...form, bloodGroup: e.target.value })} />
            <Input label="Ù…Ù„Ø§Ø­Ø¸Ø§Øª (Ø§Ø®ØªÙŠØ§Ø±ÙŠ)" value={form.notes} onChange={(e: any) => setForm({ ...form, notes: e.target.value })} />
            <p className="text-xs text-muted-foreground">Ø³ÙŠØªÙ… Ø¥ØµØ¯Ø§Ø± Ø±Ù‚Ù… Ù…Ù„Ù Ø·Ø¨ÙŠ ØªÙ„Ù‚Ø§Ø¦ÙŠØ§Ù‹. Ø§Ù„Ø­Ø³Ø§Ø¨ Ø¨Ø¯ÙˆÙ† ÙƒÙ„Ù…Ø© Ù…Ø±ÙˆØ± Ù„Ø§ ÙŠÙ…ÙƒÙ†Ù‡ Ø§Ù„Ø¯Ø®ÙˆÙ„ Ø­ØªÙ‰ ÙŠÙÙØ¹Ù‘Ù„.</p>
            <div className="flex gap-2 justify-end pt-2">
              <Button variant="outline" onClick={() => setCreateOpen(false)}>Ø¥Ù„ØºØ§Ø¡</Button>
              <Button loading={saving} onClick={submitCreate}>Ø­ÙØ¸</Button>
            </div>
          </div>
        </Modal>
      </div>
    </DashboardLayout>
  );
}
