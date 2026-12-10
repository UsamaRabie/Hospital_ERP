'use client';
import { DATE_LOCALE } from '@/lib/format';

import { useState, useEffect } from 'react';
import { DashboardLayout } from '@/components/shared/DashboardLayout';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Modal } from '@/components/ui/modal';
import { patientApi } from '@/lib/api';
import { Plus, Edit2, Trash2, Heart } from 'lucide-react';
import toast from 'react-hot-toast';

const relationOptions = [
  { value: 'wife', label: 'زوجة' },
  { value: 'husband', label: 'زوج' },
  { value: 'son', label: 'ابن' },
  { value: 'daughter', label: 'ابنة' },
  { value: 'mother', label: 'أم' },
  { value: 'father', label: 'أب' },
  { value: 'sister', label: 'أخت' },
  { value: 'brother', label: 'أخ' },
  { value: 'other', label: 'آخر' },
];

export const dynamic = 'force-dynamic';

export default function FamilyPage() {
  const [members, setMembers] = useState<any[]>([]);
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<{ id: string; name: string } | null>(null);
  const [form, setForm] = useState({ name: '', relation: 'wife', gender: 'female', dateOfBirth: '' });

  useEffect(() => { loadMembers(); }, []);

  const loadMembers = async () => {
    try { const res = await patientApi.getFamilyMembers(); setMembers(res.data.familyMembers || []); }
    catch (e) { console.error(e); }
  };

  const openAdd = () => { setEditing(null); setForm({ name: '', relation: 'wife', gender: 'female', dateOfBirth: '' }); setShowModal(true); };
  const openEdit = (m: any) => { setEditing(m); setForm({ name: m.name, relation: m.relation, gender: m.gender, dateOfBirth: m.dateOfBirth?.split('T')[0] || '' }); setShowModal(true); };

  const handleSave = async () => {
    if (!form.name) { toast.error('الاسم مطلوب'); return; }
    try {
      if (editing) {
        await patientApi.updateFamilyMember(editing._id, form);
      } else {
        await patientApi.addFamilyMember(form);
      }
      setShowModal(false);
      loadMembers();
      toast.success(editing ? 'تم التحديث' : 'تمت الإضافة');
    } catch (e) { console.error(e); toast.error('حدث خطأ'); }
  };

  const handleDelete = async (id: string) => {
    try { await patientApi.deleteFamilyMember(id); loadMembers(); toast.success('تم الحذف'); }
    catch (e) { console.error(e); }
  };

  return (
    <DashboardLayout allowedRoles={['patient']}>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div><h1 className="text-3xl font-bold">أفراد العائلة</h1><p className="text-muted-foreground mt-1">إدارة ملفات أفراد عائلتك الطبية</p></div>
          <Button onClick={openAdd}><Plus className="h-4 w-4 ml-2" />إضافة فرد</Button>
        </div>
        {members.length === 0 ? (
          <Card><CardContent className="py-16 text-center text-muted-foreground">لم تقم بإضافة أي فرد بعد</CardContent></Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {members.map((m: any) => (
              <Card key={m._id}>
                <CardHeader className="pb-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className="h-10 w-10 rounded-full bg-primary/10 flex items-center justify-center">
                        <Heart className="h-5 w-5 text-primary" />
                      </div>
                      <div>
                        <CardTitle className="text-lg">{m.name}</CardTitle>
                        <p className="text-sm text-muted-foreground">{relationOptions.find((r) => r.value === m.relation)?.label || m.relation}</p>
                      </div>
                    </div>
                    <div className="flex gap-1">
                      <button onClick={() => openEdit(m)} className="p-2 hover:bg-muted rounded-lg"><Edit2 className="h-4 w-4" /></button>
                      <button onClick={() => setDeleteConfirm({ id: m._id, name: m.name })} className="p-2 hover:bg-muted rounded-lg text-red-500"><Trash2 className="h-4 w-4" /></button>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="text-sm text-muted-foreground space-y-1">
                  <p>النوع: {m.gender === 'male' ? 'ذكر' : 'أنثى'}</p>
                  {m.dateOfBirth && <p>تاريخ الميلاد: {new Date(m.dateOfBirth).toLocaleDateString(DATE_LOCALE)}</p>}
                  <p>الأمراض المزمنة: {m.chronicDiseases?.length || 0}</p>
                  <p>السجلات الطبية: {m.medicalHistory?.length || 0}</p>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>
      <Modal isOpen={showModal} onClose={() => setShowModal(false)} title={editing ? 'تعديل فرد' : 'إضافة فرد'} size="md">
        <div className="space-y-4">
          <Input label="الاسم" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <div><label className="block text-sm font-medium mb-1">صلة القرابة</label>
            <select value={form.relation} onChange={(e) => setForm({ ...form, relation: e.target.value })} className="w-full border rounded-lg px-3 py-2 bg-background">
              {relationOptions.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
            </select>
          </div>
          <div><label className="block text-sm font-medium mb-1">النوع</label>
            <select value={form.gender} onChange={(e) => setForm({ ...form, gender: e.target.value })} className="w-full border rounded-lg px-3 py-2 bg-background">
              <option value="male">ذكر</option>
              <option value="female">أنثى</option>
            </select>
          </div>
          <Input label="تاريخ الميلاد" type="date" max={new Date().toISOString().split('T')[0]} value={form.dateOfBirth} onChange={(e) => setForm({ ...form, dateOfBirth: e.target.value })} />
          <Button className="w-full" onClick={handleSave}>{editing ? 'تحديث' : 'إضافة'}</Button>
        </div>
      </Modal>

      <Modal isOpen={!!deleteConfirm} onClose={() => setDeleteConfirm(null)} title="تأكيد الحذف" size="sm">
        <div className="text-center space-y-4 py-2">
          <div className="h-16 w-16 rounded-full bg-red-100 dark:bg-red-900/30 flex items-center justify-center mx-auto">
            <Trash2 className="h-8 w-8 text-red-500" />
          </div>
          <p className="text-muted-foreground">هل أنت متأكد من حذف <span className="font-semibold text-foreground">{deleteConfirm?.name}</span>؟</p>
          <p className="text-xs text-red-500">هذا الإجراء لا يمكن التراجع عنه</p>
          <div className="flex gap-3 pt-2">
            <Button variant="outline" className="flex-1" onClick={() => setDeleteConfirm(null)}>إلغاء</Button>
            <Button className="flex-1 bg-red-600 hover:bg-red-700" onClick={() => { if (deleteConfirm) { handleDelete(deleteConfirm.id); setDeleteConfirm(null); } }}>حذف</Button>
          </div>
        </div>
      </Modal>
    </DashboardLayout>
  );
}
