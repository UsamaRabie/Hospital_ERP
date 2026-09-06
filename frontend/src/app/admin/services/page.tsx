'use client';

import { useCallback, useEffect, useState } from 'react';
import { DashboardLayout } from '@/components/shared/DashboardLayout';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Modal } from '@/components/ui/modal';
import Pagination, { PaginationState } from '@/components/shared/Pagination';
import { servicesApi } from '@/lib/api';
import toast from 'react-hot-toast';
import { BriefcaseMedical, Plus, Pencil, Power, Trash2 } from 'lucide-react';

const categoryLabels: Record<string, string> = {
  consultation: 'Ø§Ø³ØªØ´Ø§Ø±Ø©',
  lab: 'ØªØ­Ø§Ù„ÙŠÙ„',
  imaging: 'Ø£Ø´Ø¹Ø©',
  procedure: 'Ø¥Ø¬Ø±Ø§Ø¡',
  other: 'Ø£Ø®Ø±Ù‰',
};

const fmt = (n: number) => Number(n ?? 0).toLocaleString('ar-EG', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

interface ServiceRow {
  _id: string;
  code: string;
  name: string;
  description?: string;
  category: string;
  defaultPrice: number;
  currency: string;
  active: boolean;
}

const emptyForm = { code: '', name: '', category: 'consultation', defaultPrice: '', description: '' };

export default function AdminServicesPage() {
  const [rows, setRows] = useState<ServiceRow[]>([]);
  const [pagination, setPagination] = useState<PaginationState>({ page: 1, pages: 1, total: 0 });
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [loading, setLoading] = useState(true);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<ServiceRow | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);

  const load = useCallback(() => {
    setLoading(true);
    const params: Record<string, string | number> = { page, limit: 20 };
    if (search.trim()) params.q = search.trim();
    if (categoryFilter) params.category = categoryFilter;
    servicesApi.list(params)
      .then((res) => {
        setRows(res.data.services || []);
        setPagination({
          page: res.data.pagination?.page || page,
          pages: res.data.pagination?.pages || 1,
          total: res.data.pagination?.total || 0,
        });
      })
      .catch(() => toast.error('ØªØ¹Ø°Ø± ØªØ­Ù…ÙŠÙ„ Ø§Ù„Ø®Ø¯Ù…Ø§Øª'))
      .finally(() => setLoading(false));
  }, [page, search, categoryFilter]);

  useEffect(() => { load(); }, [load]);

  const openCreate = () => {
    setEditing(null);
    setForm(emptyForm);
    setFormOpen(true);
  };

  const openEdit = (svc: ServiceRow) => {
    setEditing(svc);
    setForm({ code: svc.code, name: svc.name, category: svc.category, defaultPrice: String(svc.defaultPrice), description: svc.description || '' });
    setFormOpen(true);
  };

  const save = async () => {
    if (form.code.trim().length < 2 || form.name.trim().length < 2 || !Number.isFinite(Number(form.defaultPrice)) || Number(form.defaultPrice) < 0) {
      toast.error('Ø£ÙƒÙ…Ù„ Ø§Ù„ÙƒÙˆØ¯ ÙˆØ§Ù„Ø§Ø³Ù… ÙˆØ§Ù„Ø³Ø¹Ø±');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        code: form.code.trim(),
        name: form.name.trim(),
        category: form.category,
        defaultPrice: Number(form.defaultPrice),
        description: form.description.trim() || undefined,
      };
      if (editing) await servicesApi.update(editing._id, payload);
      else await servicesApi.create(payload);
      toast.success(editing ? 'ØªÙ… ØªØ­Ø¯ÙŠØ« Ø§Ù„Ø®Ø¯Ù…Ø©' : 'ØªÙ…Øª Ø¥Ø¶Ø§ÙØ© Ø§Ù„Ø®Ø¯Ù…Ø©');
      setFormOpen(false);
      load();
    } catch (e: unknown) {
      const msg = (e as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(msg || 'ØªØ¹Ø°Ø± Ø§Ù„Ø­ÙØ¸');
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (svc: ServiceRow) => {
    try {
      await servicesApi.setStatus(svc._id, !svc.active);
      toast.success(svc.active ? 'ØªÙ… Ø¥ÙŠÙ‚Ø§Ù Ø§Ù„Ø®Ø¯Ù…Ø©' : 'ØªÙ… ØªÙ†Ø´ÙŠØ· Ø§Ù„Ø®Ø¯Ù…Ø©');
      load();
    } catch {
      toast.error('ØªØ¹Ø°Ø± Ø§Ù„ØªØºÙŠÙŠØ±');
    }
  };

  const remove = async (svc: ServiceRow) => {
    try {
      await servicesApi.remove(svc._id);
      toast.success('ØªÙ… Ø­Ø°Ù Ø§Ù„Ø®Ø¯Ù…Ø©');
      load();
    } catch {
      toast.error('Ù„Ø§ ØªÙØ­Ø°Ù Ø®Ø¯Ù…Ø© Ù…Ø³ØªØ®Ø¯Ù…Ø© ÙÙŠ ÙÙˆØ§ØªÙŠØ± â€” Ø£ÙˆÙ‚ÙÙ‡Ø§ Ø¨Ø¯Ù„Ø§Ù‹ Ù…Ù† Ø°Ù„Ùƒ');
    }
  };

  return (
    <DashboardLayout allowedRoles={['hospital_admin']}>
      <div className="space-y-6">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div>
            <h1 className="text-2xl font-bold flex items-center gap-2"><BriefcaseMedical className="h-6 w-6 text-primary" /> ÙƒØªØ§Ù„ÙˆØ¬ Ø§Ù„Ø®Ø¯Ù…Ø§Øª</h1>
            <p className="text-muted-foreground mt-1 text-sm">Ø£Ø³Ø¹Ø§Ø± Ù…ÙˆØ­Ø¯Ø© Ù„ÙƒÙ„ Ø§Ù„ÙØ±ÙˆØ¹ â€” Ø§Ù„ÙÙˆØ§ØªÙŠØ± ØªÙØ³Ø¹ÙŽÙ‘Ø± Ù…Ù† Ù‡Ù†Ø§ ÙÙ‚Ø·</p>
          </div>
          <Button onClick={openCreate}><Plus className="h-4 w-4 ml-1" /> Ø®Ø¯Ù…Ø© Ø¬Ø¯ÙŠØ¯Ø©</Button>
        </div>

        <div className="flex flex-wrap gap-3">
          <Input
            placeholder="Ø§Ø¨Ø­Ø« Ø¨Ø§Ù„ÙƒÙˆØ¯ Ø£Ùˆ Ø§Ù„Ø§Ø³Ù…..."
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            className="max-w-xs"
          />
          <Select
            placeholder="ÙƒÙ„ Ø§Ù„ØªØµÙ†ÙŠÙØ§Øª"
            value={categoryFilter}
            onChange={(e) => { setCategoryFilter(e.target.value); setPage(1); }}
            options={[
              { value: '', label: 'ÙƒÙ„ Ø§Ù„ØªØµÙ†ÙŠÙØ§Øª' },
              ...Object.entries(categoryLabels).map(([v, l]) => ({ value: v, label: l })),
            ]}
            className="max-w-[180px]"
          />
        </div>

        <Card>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b bg-muted/40 text-muted-foreground">
                    <th className="p-3 text-right">Ø§Ù„ÙƒÙˆØ¯</th>
                    <th className="p-3 text-right">Ø§Ù„Ø§Ø³Ù…</th>
                    <th className="p-3 text-right">Ø§Ù„ØªØµÙ†ÙŠÙ</th>
                    <th className="p-3 text-right">Ø§Ù„Ø³Ø¹Ø±</th>
                    <th className="p-3 text-right">Ø§Ù„Ø­Ø§Ù„Ø©</th>
                    <th className="p-3 text-right">Ø¥Ø¬Ø±Ø§Ø¡Ø§Øª</th>
                  </tr>
                </thead>
                <tbody>
                  {loading && (
                    <tr><td colSpan={6} className="p-6 text-center text-muted-foreground">...Ø¬Ø§Ø±ÙŠ Ø§Ù„ØªØ­Ù…ÙŠÙ„</td></tr>
                  )}
                  {!loading && rows.length === 0 && (
                    <tr><td colSpan={6} className="p-6 text-center text-muted-foreground">Ù„Ø§ ØªÙˆØ¬Ø¯ Ø®Ø¯Ù…Ø§Øª â€” Ø£Ø¶Ù Ø£ÙˆÙ„ Ø®Ø¯Ù…Ø©</td></tr>
                  )}
                  {rows.map((svc) => (
                    <tr key={svc._id} className="border-b last:border-0 hover:bg-muted/30">
                      <td className="p-3 font-mono">{svc.code}</td>
                      <td className="p-3">{svc.name}</td>
                      <td className="p-3">{categoryLabels[svc.category] || svc.category}</td>
                      <td className="p-3 font-semibold">{fmt(svc.defaultPrice)} {svc.currency}</td>
                      <td className="p-3">
                        <span className={`px-2 py-1 rounded-full text-xs ${svc.active ? 'bg-green-100 text-green-700' : 'bg-slate-100 text-slate-600'}`}>
                          {svc.active ? 'Ù…ÙØ¹Ù„Ø©' : 'Ù…ÙˆÙ‚ÙˆÙØ©'}
                        </span>
                      </td>
                      <td className="p-3">
                        <div className="flex gap-1">
                          <Button variant="ghost" size="sm" onClick={() => openEdit(svc)}><Pencil className="h-4 w-4" /></Button>
                          <Button variant="ghost" size="sm" onClick={() => toggleActive(svc)}><Power className="h-4 w-4" /></Button>
                          <Button variant="ghost" size="sm" onClick={() => remove(svc)}><Trash2 className="h-4 w-4 text-destructive" /></Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>

        <Pagination {...pagination} onChange={setPage} label="Ø®Ø¯Ù…Ø©" />

        <Modal isOpen={formOpen} onClose={() => setFormOpen(false)} title={editing ? 'ØªØ¹Ø¯ÙŠÙ„ Ø®Ø¯Ù…Ø©' : 'Ø®Ø¯Ù…Ø© Ø¬Ø¯ÙŠØ¯Ø©'}>
          <div className="space-y-4">
            <Input
              placeholder="Ø§Ù„ÙƒÙˆØ¯ (Ù„Ø§ØªÙŠÙ†ÙŠØŒ Ù…Ø«Ù„ CONSULTATION)"
              value={form.code}
              disabled={!!editing}
              onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
            />
            <Input placeholder="Ø§Ø³Ù… Ø§Ù„Ø®Ø¯Ù…Ø©" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <Select
              label="Ø§Ù„ØªØµÙ†ÙŠÙ"
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value })}
              options={Object.entries(categoryLabels).map(([v, l]) => ({ value: v, label: l }))}
            />
            <Input
              type="number"
              min="0"
              step="0.01"
              placeholder="Ø§Ù„Ø³Ø¹Ø± Ø§Ù„Ø§ÙØªØ±Ø§Ø¶ÙŠ"
              value={form.defaultPrice}
              onChange={(e) => setForm({ ...form, defaultPrice: e.target.value })}
            />
            <Input
              placeholder="ÙˆØµÙ (Ø§Ø®ØªÙŠØ§Ø±ÙŠ)"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
            />
            <Button className="w-full" onClick={save} disabled={saving}>{saving ? '...Ø¬Ø§Ø±ÙŠ Ø§Ù„Ø­ÙØ¸' : 'Ø­ÙØ¸'}</Button>
          </div>
        </Modal>
      </div>
    </DashboardLayout>
  );
}
