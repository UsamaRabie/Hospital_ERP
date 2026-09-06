'use client';

import { useCallback, useEffect, useState } from 'react';
import { DashboardLayout } from '@/components/shared/DashboardLayout';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { auditApi } from '@/lib/api';
import toast from 'react-hot-toast';
import { History } from 'lucide-react';

const roleLabels: Record<string, string> = {
  super_admin: 'مدير أعلى',
  hospital_admin: 'مدير مستشفى',
  admin: 'مدير',
  accountant: 'محاسب',
  receptionist: 'استقبال',
  nurse: 'تمريض',
  doctor: 'طبيب',
  patient: 'مريض',
  staff: 'مساعد طبيب',
  system: 'النظام',
};

export default function AuditLogPage() {
  const [logs, setLogs] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [actionFilter, setActionFilter] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(() => {
    setLoading(true);
    const params: Record<string, string | number> = { page, limit: 50 };
    if (search) params.search = search;
    if (actionFilter) params.action = actionFilter;
    auditApi.getLogs(params)
      .then((res) => {
        setLogs(res.data.logs || []);
        setTotal(res.data.pagination?.total || 0);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [page, search, actionFilter]);

  useEffect(() => { load(); }, [load]);

  return (
    <DashboardLayout allowedRoles={['super_admin', 'hospital_admin', 'admin']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><History className="h-6 w-6 text-primary" /> سجل التدقيق</h1>
          <p className="text-muted-foreground mt-1 text-sm">{total} سجل — للعرض فقط، لا يمكن التعديل أو الحذف</p>
        </div>

        <div className="flex flex-wrap gap-3">
          <input
            placeholder="بحث باسم المستخدم"
            value={search}
            onChange={(e) => { setPage(1); setSearch(e.target.value); }}
            className="h-10 rounded-lg border border-input bg-background px-3 text-sm"
          />
          <input
            placeholder="تصفية بالحدث (مثال: appointments.confirmed)"
            value={actionFilter}
            onChange={(e) => { setPage(1); setActionFilter(e.target.value); }}
            dir="ltr"
            className="h-10 rounded-lg border border-input bg-background px-3 text-sm flex-1 min-w-[220px]"
          />
        </div>

        {loading ? (
          <Card><CardContent className="p-10 text-center"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto" /></CardContent></Card>
        ) : logs.length === 0 ? (
          <Card><CardContent className="p-10 text-center text-muted-foreground">لا توجد سجلات</CardContent></Card>
        ) : (
          <Card>
            <CardContent className="p-0">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-muted-foreground">
                    <th className="p-3 text-right font-medium">الوقت</th>
                    <th className="p-3 text-right font-medium">المستخدم</th>
                    <th className="p-3 text-right font-medium">الحدث</th>
                    <th className="p-3 text-right font-medium">المورد</th>
                    <th className="p-3 text-right font-medium">IP</th>
                  </tr>
                </thead>
                <tbody>
                  {logs.map((log) => (
                    <tr key={log._id} className="border-b last:border-0 hover:bg-muted/40">
                      <td className="p-3 whitespace-nowrap text-muted-foreground">
                        {new Date(log.createdAt).toLocaleString('ar-EG')}
                      </td>
                      <td className="p-3">
                        <p>{log.actorName || 'غير معروف'}</p>
                        <Badge variant="outline" className="mt-1">{roleLabels[log.actorRole || ''] || log.actorRole}</Badge>
                      </td>
                      <td className="p-3"><code dir="ltr" className="text-xs bg-muted px-1.5 py-0.5 rounded">{log.action}</code></td>
                      <td className="p-3 text-xs text-muted-foreground" dir="ltr">
                        {log.resourceType}{log.resourceId ? `#${String(log.resourceId).slice(-6)}` : ''}
                      </td>
                      <td className="p-3 text-xs text-muted-foreground" dir="ltr">{log.ipAddress || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>
        )}

        {total > 50 && (
          <div className="flex justify-center items-center gap-2">
            <button disabled={page <= 1} onClick={() => setPage(page - 1)} className="px-3 py-1.5 rounded-lg border text-sm disabled:opacity-40">السابق</button>
            <span className="text-sm px-2">{page} / {Math.ceil(total / 50)}</span>
            <button disabled={page >= Math.ceil(total / 50)} onClick={() => setPage(page + 1)} className="px-3 py-1.5 rounded-lg border text-sm disabled:opacity-40">التالي</button>
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
