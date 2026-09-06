'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { analyticsApi } from '@/lib/api';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';
import { useAppSelector } from '@/hooks/redux';
import toast from 'react-hot-toast';
import { Download } from 'lucide-react';

interface AnalyticsExportProps {
  endpoint: string;
  filters: Record<string, string>;
  disabled?: boolean;
}

export default function AnalyticsExport({ endpoint, filters, disabled }: AnalyticsExportProps) {
  const user = useAppSelector((s) => s.auth.user);
  const [loading, setLoading] = useState(false);

  if (!hasPermission(user?.permissions, PERMISSIONS.ANALYTICS_EXPORT)) {
    return null;
  }

  const handleExport = async () => {
    setLoading(true);
    try {
      const res = await analyticsApi.export(endpoint, filters);
      const blob = new Blob([res.data], { type: 'text/csv;charset=utf-8;' });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${endpoint}_report_${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);
      toast.success('تم تصدير التقرير بنجاح');
    } catch {
      toast.error('فشل في تصدير التقرير');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Button
      variant="outline"
      onClick={handleExport}
      disabled={disabled || loading}
      loading={loading}
      className="flex items-center gap-2"
    >
      <Download className="h-4 w-4" />
      تصدير CSV
    </Button>
  );
}
