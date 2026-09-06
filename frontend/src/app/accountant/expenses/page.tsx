'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import ExpenseManager from '@/components/expenses/ExpenseManager';
import { Wallet } from 'lucide-react';

export default function ExpensesPage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'admin', 'accountant']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><Wallet className="h-6 w-6 text-primary" /> المصروفات</h1>
          <p className="text-muted-foreground mt-1 text-sm">إدارة مصروفات المستشفى وسير العمل</p>
        </div>
        <ExpenseManager />
      </div>
    </DashboardLayout>
  );
}
