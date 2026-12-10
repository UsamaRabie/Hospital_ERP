'use client';

import { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { hospitalApi } from '@/lib/api';
import { Filter } from 'lucide-react';

interface AnalyticsFiltersProps {
  onChange: (filters: { startDate?: string; endDate?: string; branchId?: string; departmentId?: string }) => void;
  showBranch?: boolean;
  showDepartment?: boolean;
}

export default function AnalyticsFilters({ onChange, showBranch = false, showDepartment = false }: AnalyticsFiltersProps) {
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [branchId, setBranchId] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [branches, setBranches] = useState<Array<{ _id: string; name: string }>>([]);
  const [departments, setDepartments] = useState<Array<{ _id: string; name: string }>>([]);

  useEffect(() => {
    if (showBranch) {
      /* /hospital/branches answers {success, branches}, with no `data` key. */
      hospitalApi.getBranches().then((res) => setBranches(res.data.branches ?? [])).catch(() => {});
    }
    if (showDepartment) {
      hospitalApi.listDepartments().then((res) => setDepartments(res.data.departments ?? [])).catch(() => {});
    }
  }, [showBranch, showDepartment]);

  const handleApply = () => {
    const filters: { startDate?: string; endDate?: string; branchId?: string; departmentId?: string } = {};
    if (startDate) filters.startDate = startDate;
    if (endDate) filters.endDate = endDate;
    if (showBranch && branchId) filters.branchId = branchId;
    if (showDepartment && departmentId) filters.departmentId = departmentId;
    onChange(filters);
  };

  return (
    <div className="flex flex-wrap items-end gap-4 p-4 bg-card rounded-xl border border-border/60">
      <div className="flex-1 min-w-[180px]">
        <Input
          label="من تاريخ"
          type="date"
          value={startDate}
          onChange={(e) => setStartDate(e.target.value)}
        />
      </div>
      <div className="flex-1 min-w-[180px]">
        <Input
          label="إلى تاريخ"
          type="date"
          value={endDate}
          onChange={(e) => setEndDate(e.target.value)}
        />
      </div>
      {showBranch && (
        <div className="flex-1 min-w-[180px]">
          <Select
            label="الفرع"
            value={branchId}
            onChange={(e) => setBranchId(e.target.value)}
            options={branches.map((b) => ({ value: b._id, label: b.name }))}
            placeholder="جميع الفروع"
          />
        </div>
      )}
      {showDepartment && (
        <div className="flex-1 min-w-[180px]">
          <Select
            label="القسم"
            value={departmentId}
            onChange={(e) => setDepartmentId(e.target.value)}
            options={departments.map((d) => ({ value: d._id, label: d.name }))}
            placeholder="جميع الأقسام"
          />
        </div>
      )}
      <Button onClick={handleApply} className="flex items-center gap-2">
        <Filter className="h-4 w-4" />
        تطبيق
      </Button>
    </div>
  );
}
