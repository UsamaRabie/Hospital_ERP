'use client';

import { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { analyticsApi } from '@/lib/api';
import { analyticsBody, performanceRows } from '@/lib/analyticsPayload';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';
import { useAppSelector } from '@/hooks/redux';
import toast from 'react-hot-toast';
import { ArrowUpDown } from 'lucide-react';

interface DoctorPerformance {
  _id?: string;
  name?: string;
  doctor?: string;
  department?: string;
  departmentName?: string;
  specialty?: string;
  appointments?: number;
  completed?: number;
  cancelled?: number;
  noShow?: number;
  patients?: number;
  patientsServed?: number;
  revenue?: number;
}

interface DoctorPerformanceTableProps {
  data?: DoctorPerformance[];
}

type SortKey = 'name' | 'department' | 'appointments' | 'completed' | 'cancelled' | 'noShow' | 'patients';

export default function DoctorPerformanceTable({ data: propData }: DoctorPerformanceTableProps) {
  const user = useAppSelector((s) => s.auth.user);
  const [data, setData] = useState<DoctorPerformance[]>(propData || []);
  const [loading, setLoading] = useState(!propData);
  const [sortKey, setSortKey] = useState<SortKey>('appointments');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  useEffect(() => {
    if (propData) {
      setData(propData);
      setLoading(false);
      return;
    }
    if (!hasPermission(user?.permissions, PERMISSIONS.ANALYTICS_VIEW)) {
      toast.error('ليس لديك صلاحية عرض التحليلات');
      return;
    }
    fetchData();
  }, [user, propData]);

  const fetchData = async () => {
    setLoading(true);
    try {
      const res = await analyticsApi.getDoctors();
      setData(performanceRows(analyticsBody(res), 'doctor') as unknown as DoctorPerformance[]);
    } catch {
      toast.error('فشل في تحميل بيانات الأطباء');
    } finally {
      setLoading(false);
    }
  };

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir(sortDir === 'asc' ? 'desc' : 'asc');
    } else {
      setSortKey(key);
      setSortDir('desc');
    }
  };

  const sorted = [...data].sort((a, b) => {
    const aVal = a[sortKey];
    const bVal = b[sortKey];
    if (typeof aVal === 'string' && typeof bVal === 'string') {
      return sortDir === 'asc' ? aVal.localeCompare(bVal) : bVal.localeCompare(aVal);
    }
    return sortDir === 'asc' ? (aVal as number) - (bVal as number) : (bVal as number) - (aVal as number);
  });

  const SortHeader = ({ label, key }: { label: string; key: SortKey }) => (
    <th
      className="text-right py-3 px-3 font-medium text-muted-foreground cursor-pointer hover:text-foreground transition-colors select-none"
      onClick={() => handleSort(key)}
    >
      <div className="flex items-center gap-1 justify-end">
        {label}
        <ArrowUpDown className="h-3 w-3" />
      </div>
    </th>
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-sm font-medium">أداء الأطباء</CardTitle>
      </CardHeader>
      <CardContent>
        {loading ? (
          <div className="space-y-3">
            {Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-12 w-full" />)}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border/60">
                  <SortHeader label="الطبيب" key="name" />
                  <SortHeader label="القسم" key="department" />
                  <SortHeader label="المواعيد" key="appointments" />
                  <SortHeader label="المكتملة" key="completed" />
                  <SortHeader label="المغلقة" key="cancelled" />
                  <SortHeader label="لم يحضر" key="noShow" />
                  <SortHeader label="المرضى" key="patients" />
                </tr>
              </thead>
              <tbody>
                {sorted.map((doc) => (
                  <tr key={doc._id} className="border-b border-border/30 hover:bg-muted/50">
                    <td className="py-2 px-3 font-medium">{doc.name}</td>
                    <td className="py-2 px-3">
                      <Badge variant="info">{doc.departmentName || doc.department || '-'}</Badge>
                    </td>
                    <td className="py-2 px-3">{doc.appointments}</td>
                    <td className="py-2 px-3">
                      <Badge variant="success">{doc.completed}</Badge>
                    </td>
                    <td className="py-2 px-3">
                      <Badge variant="destructive">{doc.cancelled}</Badge>
                    </td>
                    <td className="py-2 px-3">
                      <Badge variant="warning">{doc.noShow}</Badge>
                    </td>
                    <td className="py-2 px-3">{doc.patients}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
