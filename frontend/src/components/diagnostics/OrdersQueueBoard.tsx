'use client';
import RowActions from '@/components/shared/RowActions';
import { DATE_LOCALE } from '@/lib/format';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import Pagination, { PaginationState } from '@/components/shared/Pagination';
import { diagnosticsApi } from '@/lib/api';
import { ORDER_STATUS_LABELS as STATUS_LABELS, PRIORITY_LABELS } from '@/lib/diagnosticsLabels';
import { useAppSelector } from '@/hooks/redux';
import toast from 'react-hot-toast';
import { FlaskConical, ScanLine, Search } from 'lucide-react';

interface OrderRow {
  _id: string;
  domain: 'lab' | 'radiology';
  orderNumber: string;
  status: string;
  priority: string;
  patient?: { name?: string; mrn?: string };
  items: Array<{ serviceName: string }>;
  orderedAt: string;
  specimen?: unknown;
  billedInvoice?: unknown;
}

const STATUS_TABS: Array<{ key: string; label: string }> = [
  { key: '', label: 'الكل' },
  { key: 'ordered', label: 'جديدة' },
  { key: 'accepted', label: 'مقبولة' },
  { key: 'in_progress', label: 'قيد التنفيذ' },
  { key: 'completed', label: 'مكتملة' },
  { key: 'cancelled', label: 'ملغاة' },
];

export default function OrdersQueueBoard({ domain, basePath }: { domain: 'lab' | 'radiology' | 'all'; basePath: string }) {
  const { user } = useAppSelector((state) => state.auth);
  const role = user?.role || '';
  const isAdmin = role === 'hospital_admin';
  const isDeptTech =
    (domain === 'lab' && role === 'lab_technician') || (domain === 'radiology' && role === 'radiology_technician');

  const [rows, setRows] = useState<OrderRow[]>([]);
  const [status, setStatus] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState<PaginationState>({ page: 1, pages: 1, total: 0 });
  const [loading, setLoading] = useState(true);

  const load = useCallback(() => {
    setLoading(true);
    const params: Record<string, string | number> = { page, limit: 15 };
    if (domain !== 'all') params.domain = domain;
    if (status) params.status = status;
    if (q.trim()) params.q = q.trim();
    diagnosticsApi.list(params)
      .then((res) => {
        setRows(res.data.orders || []);
        setPagination({
          page: res.data.pagination?.page || page,
          pages: res.data.pagination?.pages || 1,
          total: res.data.pagination?.total || 0,
        });
      })
      .catch(() => toast.error('تعذر تحميل الطلبات'))
      .finally(() => setLoading(false));
  }, [domain, status, page, q]);

  useEffect(() => {
    load();
  }, [load]);

  const act = async (id: string, fn: () => Promise<unknown>, doneMsg: string) => {
    try {
      await fn();
      toast.success(doneMsg);
      load();
    } catch {
      /* interceptor shows the server message */
    }
  };

  const canOperate = isDeptTech || isAdmin;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {STATUS_TABS.map((t) => (
          <button
            key={t.key}
            onClick={() => {
              setStatus(t.key);
              setPage(1);
            }}
            className={`px-3 py-1.5 rounded-full text-sm transition-colors ${
              status === t.key ? 'bg-primary text-primary-foreground' : 'bg-muted hover:bg-muted/70'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="relative max-w-sm">
        <Search className="absolute right-3 top-2.5 h-4 w-4 text-muted-foreground" />
        <Input
          className="pr-9"
          placeholder="بحث برقم الطلب أو العينة..."
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && (setPage(1), load())}
        />
      </div>

      {loading && <p className="text-muted-foreground">...جاري التحميل</p>}
      {!loading && rows.length === 0 && (
        <div className="rounded-lg border p-8 text-center text-muted-foreground">لا توجد طلبات مطابقة</div>
      )}

      {!loading && rows.length > 0 && (
        <div className="rounded-lg border overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-muted-foreground">
              <tr>
                <th className="p-3 text-right font-medium">رقم الطلب</th>
                <th className="p-3 text-right font-medium">المريض</th>
                <th className="p-3 text-right font-medium">الفحوصات</th>
                <th className="p-3 text-right font-medium">الأولوية</th>
                <th className="p-3 text-right font-medium">الحالة</th>
                <th className="p-3 text-right font-medium">التاريخ</th>
                <th className="p-3 text-right font-medium">إجراءات</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((o) => (
                <tr key={o._id} className="border-t hover:bg-muted/30">
                  <td className="p-3 font-mono whitespace-nowrap">{o.orderNumber}</td>
                  <td className="p-3">{o.patient?.name || '—'}</td>
                  <td className="p-3">{(o.items || []).map((i) => i.serviceName).join('، ')}</td>
                  <td className="p-3">
                    <Badge variant={o.priority === 'stat' ? 'destructive' : o.priority === 'urgent' ? 'default' : 'secondary'}>
                      {PRIORITY_LABELS[o.priority] || o.priority}
                    </Badge>
                  </td>
                  <td className="p-3">{STATUS_LABELS[o.status] || o.status}</td>
                  <td className="p-3 whitespace-nowrap">{new Date(o.orderedAt).toLocaleDateString(DATE_LOCALE)}</td>
                  <td className="p-3"><RowActions>
                      {canOperate && o.status === 'ordered' && (
                        <Button size="sm" variant="outline" onClick={() => act(o._id, () => diagnosticsApi.accept(o._id), 'تم قبول الطلب')}>
                          قبول
                        </Button>
                      )}
                      {canOperate && o.domain === 'lab' && !o.specimen && (o.status === 'accepted' || o.status === 'in_progress') && (
                        <Button size="sm" variant="outline" onClick={() => act(o._id, () => diagnosticsApi.specimen(o._id, { type: 'عينة عامة' }), 'تم تسجيل العينة')}>
                          عينة
                        </Button>
                      )}
                      {canOperate && o.status === 'accepted' && (
                        <Button size="sm" variant="outline" onClick={() => act(o._id, () => diagnosticsApi.start(o._id), 'بدأ التنفيذ')}>
                          بدء
                        </Button>
                      )}
                      {canOperate && (o.status === 'accepted' || o.status === 'in_progress') && (
                        <Button size="sm" variant="outline" onClick={() => act(o._id, () => diagnosticsApi.perform(o._id), 'تم تسجيل التنفيذ')}>
                          تنفيذ
                        </Button>
                      )}
                      {canOperate && ['ordered', 'accepted'].includes(o.status) && (
                        <Button size="sm" variant="ghost" className="text-destructive" onClick={() => {
                          const reason = window.prompt('سبب الإلغاء:');
                          if (reason) act(o._id, () => diagnosticsApi.cancel(o._id, reason), 'تم إلغاء الطلب');
                        }}>
                          إلغاء
                        </Button>
                      )}
                      <Link href={`${basePath}/${o._id}`}>
                        <Button size="sm" variant="secondary">
                          {o.domain === 'lab' ? <FlaskConical className="h-4 w-4" /> : <ScanLine className="h-4 w-4" />}
                          فتح
                        </Button>
                      </Link>
                    </RowActions>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Pagination {...pagination} onChange={setPage} label="طلب" />
    </div>
  );
}
