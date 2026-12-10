'use client';
import RowActions from '@/components/shared/RowActions';

import { useCallback, useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Modal } from '@/components/ui/modal';
import Pagination from '@/components/shared/Pagination';
import { medicationApi } from '@/lib/api';
import { useAppSelector } from '@/hooks/redux';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';
import { useDebouncedValue } from '@/lib/useDebouncedValue';
import toast from 'react-hot-toast';
import { Archive, Pencil, Pill, Plus, Search } from 'lucide-react';

/* Medication catalog — the master list the pharmacy dispenses against and
   doctors prescribe from. Read for every clinical role; create/edit/archive
   only appear for the permissions the backend actually enforces. */

interface Medication {
  _id: string;
  code: string;
  genericName: string;
  brandName?: string;
  strength?: string;
  dosageForm: string;
  route: string;
  unit?: string;
  instructions?: string;
  requiresPrescription?: boolean;
  controlled?: boolean;
  active: boolean;
}

const DOSAGE_FORMS = [
  { value: 'tablet', label: 'أقراص' },
  { value: 'capsule', label: 'كبسولات' },
  { value: 'syrup', label: 'شراب' },
  { value: 'suspension', label: 'معلق' },
  { value: 'injection', label: 'حقن' },
  { value: 'cream', label: 'كريم' },
  { value: 'ointment', label: 'مرهم' },
  { value: 'gel', label: 'جل' },
  { value: 'drops', label: 'قطرة' },
  { value: 'suppository', label: 'لبوس' },
  { value: 'inhaler', label: 'بخاخة' },
  { value: 'spray', label: 'سبراي' },
  { value: 'patch', label: 'لاصقة' },
  { value: 'other', label: 'أخرى' },
];

const ROUTES = [
  { value: 'oral', label: 'فموي' },
  { value: 'topical', label: 'موضعي' },
  { value: 'iv', label: 'وريدي' },
  { value: 'im', label: 'عضلي' },
  { value: 'sc', label: 'تحت الجلد' },
  { value: 'rectal', label: 'شرجي' },
  { value: 'ophthalmic', label: 'بالعين' },
  { value: 'otic', label: 'بالأذن' },
  { value: 'nasal', label: 'بالأنف' },
  { value: 'inhalation', label: 'استنشاق' },
  { value: 'sublingual', label: 'تحت اللسان' },
  { value: 'other', label: 'أخرى' },
];

const FORM_LABEL: Record<string, string> = Object.fromEntries(DOSAGE_FORMS.map((f) => [f.value, f.label]));
const ROUTE_LABEL: Record<string, string> = Object.fromEntries(ROUTES.map((r) => [r.value, r.label]));

const EMPTY_FORM = {
  code: '',
  genericName: '',
  brandName: '',
  strength: '',
  dosageForm: 'tablet',
  route: 'oral',
  unit: '',
  instructions: '',
  requiresPrescription: true,
  controlled: false,
};

export default function MedicationCatalog() {
  const user = useAppSelector((s) => s.auth.user);
  const canCreate = hasPermission(user?.permissions, PERMISSIONS.MEDICATIONS_CREATE);
  const canUpdate = hasPermission(user?.permissions, PERMISSIONS.MEDICATIONS_UPDATE);
  const canArchive = hasPermission(user?.permissions, PERMISSIONS.MEDICATIONS_ARCHIVE);

  const [rows, setRows] = useState<Medication[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const debounced = useDebouncedValue(search, 350);
  const [activeFilter, setActiveFilter] = useState('true');
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ page: 1, pages: 1, total: 0 });

  const [editing, setEditing] = useState<Medication | null>(null);
  const [form, setForm] = useState({ ...EMPTY_FORM });
  const [saving, setSaving] = useState(false);

  const load = useCallback(
    async (pageNum = 1) => {
      setLoading(true);
      try {
        const params: Record<string, string | number> = { page: pageNum, limit: 20 };
        if (debounced.trim()) params.q = debounced.trim();
        if (activeFilter !== 'all') params.active = activeFilter;
        const res = await medicationApi.list(params);
        setRows(res.data.medications || []);
        setPagination(res.data.pagination || { page: 1, pages: 1, total: 0 });
      } catch {
        toast.error('تعذر تحميل دليل الأدوية');
      } finally {
        setLoading(false);
      }
    },
    [debounced, activeFilter]
  );

  useEffect(() => {
    setPage(1);
    load(1);
  }, [load]);

  const openCreate = () => {
    setForm({ ...EMPTY_FORM });
    setEditing(null);
    setEditing({ _id: '' } as Medication);
  };

  const openEdit = (med: Medication) => {
    setForm({
      code: med.code,
      genericName: med.genericName,
      brandName: med.brandName || '',
      strength: med.strength || '',
      dosageForm: med.dosageForm,
      route: med.route,
      unit: med.unit || '',
      instructions: med.instructions || '',
      requiresPrescription: med.requiresPrescription !== false,
      controlled: !!med.controlled,
    });
    setEditing(med);
  };

  const save = async () => {
    if (!form.genericName.trim() || !form.code.trim()) {
      toast.error('الرمز والاسم العلمي مطلوبان');
      return;
    }
    setSaving(true);
    try {
      if (editing?._id) {
        await medicationApi.update(editing._id, form);
        toast.success('تم تحديث الدواء');
      } else {
        await medicationApi.create(form);
        toast.success('تمت إضافة الدواء');
      }
      setEditing(null);
      load(page);
    } catch {
      /* interceptor shows the API message */
    } finally {
      setSaving(false);
    }
  };

  const toggleArchive = async (med: Medication) => {
    try {
      await medicationApi.archive(med._id);
      toast.success(med.active ? 'تم أرشفة الدواء' : 'تم إرجاع الدواء للدليل');
      load(page);
    } catch {
      /* handled */
    }
  };

  return (
    <>
      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <CardTitle className="flex items-center gap-2 text-lg">
            <Pill className="h-5 w-5 text-primary" /> دليل الأدوية
          </CardTitle>
          <div className="flex items-center gap-2">
            <Badge variant="secondary">{pagination.total}</Badge>
            {canCreate && (
              <Button size="sm" onClick={openCreate}>
                <Plus className="h-4 w-4 ml-1" /> دواء جديد
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent>
          <div className="flex flex-col sm:flex-row gap-3 mb-4">
            <div className="relative flex-1">
              <Search className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="ابحث بالاسم أو الرمز..."
                className="pr-10"
              />
            </div>
            <div className="sm:w-48">
              <Select
                options={[
                  { value: 'true', label: 'النشطة فقط' },
                  { value: 'false', label: 'المؤرشفة' },
                  { value: 'all', label: 'الكل' },
                ]}
                value={activeFilter}
                onChange={(e) => setActiveFilter(e.target.value)}
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-right text-muted-foreground border-b">
                  <th className="py-2 px-3">الرمز</th>
                  <th className="py-2 px-3">الاسم العلمي</th>
                  <th className="py-2 px-3">الاسم التجاري</th>
                  <th className="py-2 px-3">التركيز</th>
                  <th className="py-2 px-3">الشكل</th>
                  <th className="py-2 px-3">الإعطاء</th>
                  <th className="py-2 px-3">الحالة</th>
                  <th className="py-2 px-3">إجراء</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-muted-foreground">
                      جارٍ التحميل...
                    </td>
                  </tr>
                ) : rows.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-muted-foreground">
                      لا توجد أدوية مطابقة
                    </td>
                  </tr>
                ) : (
                  rows.map((med) => (
                    <tr key={med._id} className="border-b last:border-0 hover:bg-muted/40">
                      <td className="py-3 px-3 font-mono text-xs">{med.code}</td>
                      <td className="py-3 px-3 font-medium">{med.genericName}</td>
                      <td className="py-3 px-3">{med.brandName || '—'}</td>
                      <td className="py-3 px-3">{med.strength || '—'}</td>
                      <td className="py-3 px-3">{FORM_LABEL[med.dosageForm] || med.dosageForm}</td>
                      <td className="py-3 px-3">{ROUTE_LABEL[med.route] || med.route}</td>
                      <td className="py-3 px-3">
                        <Badge variant={med.active ? 'success' : 'outline'}>
                          {med.active ? 'نشط' : 'مؤرشف'}
                        </Badge>
                        {med.controlled && (
                          <Badge variant="destructive" className="mr-1">
                            مراقب
                          </Badge>
                        )}
                      </td>
                      <td className="py-3 px-3"><RowActions>
                          {canUpdate && (
                            <Button size="sm" variant="outline" onClick={() => openEdit(med)}>
                              <Pencil className="h-4 w-4" />
                            </Button>
                          )}
                          {canArchive && (
                            <Button size="sm" variant="ghost" onClick={() => toggleArchive(med)}>
                              <Archive className="h-4 w-4" />
                            </Button>
                          )}
                        </RowActions>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <Pagination
            page={pagination.page}
            pages={pagination.pages}
            total={pagination.total}
            label="دواء"
            onChange={(p) => {
              setPage(p);
              load(p);
            }}
          />
        </CardContent>
      </Card>

      <Modal
        isOpen={!!editing}
        onClose={() => setEditing(null)}
        title={editing?._id ? 'تعديل دواء' : 'دواء جديد'}
        size="lg"
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium mb-1.5">الرمز</label>
              <Input
                value={form.code}
                onChange={(e) => setForm({ ...form, code: e.target.value })}
                placeholder="AMOX500"
                dir="ltr"
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1.5">الاسم العلمي</label>
              <Input
                value={form.genericName}
                onChange={(e) => setForm({ ...form, genericName: e.target.value })}
                placeholder="Amoxicillin"
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1.5">الاسم التجاري</label>
              <Input
                value={form.brandName}
                onChange={(e) => setForm({ ...form, brandName: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1.5">التركيز</label>
              <Input
                value={form.strength}
                onChange={(e) => setForm({ ...form, strength: e.target.value })}
                placeholder="500 mg"
              />
            </div>
            <Select
              label="شكل الجرعة"
              options={DOSAGE_FORMS}
              value={form.dosageForm}
              onChange={(e) => setForm({ ...form, dosageForm: e.target.value })}
            />
            <Select
              label="طريقة الإعطاء"
              options={ROUTES}
              value={form.route}
              onChange={(e) => setForm({ ...form, route: e.target.value })}
            />
            <div>
              <label className="block text-sm font-medium mb-1.5">الوحدة</label>
              <Input value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1.5">تعليمات</label>
              <Input
                value={form.instructions}
                onChange={(e) => setForm({ ...form, instructions: e.target.value })}
              />
            </div>
          </div>
          <div className="flex flex-wrap gap-4 text-sm">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={form.requiresPrescription}
                onChange={(e) => setForm({ ...form, requiresPrescription: e.target.checked })}
              />
              يحتاج روشتة
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={form.controlled}
                onChange={(e) => setForm({ ...form, controlled: e.target.checked })}
              />
              دواء مراقب
            </label>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setEditing(null)} disabled={saving}>
              إلغاء
            </Button>
            <Button onClick={save} disabled={saving}>
              {saving ? 'جارٍ الحفظ...' : 'حفظ'}
            </Button>
          </div>
        </div>
      </Modal>
    </>
  );
}
