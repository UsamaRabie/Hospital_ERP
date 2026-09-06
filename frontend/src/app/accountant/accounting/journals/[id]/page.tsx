'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import JournalDetails from '@/components/accounting/JournalDetails';
import { useParams } from 'next/navigation';

export default function JournalDetailPage() {
  const params = useParams();
  const id = params.id as string;

  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'admin', 'accountant']}>
      <div className="space-y-6">
        <JournalDetails journalId={id} />
      </div>
    </DashboardLayout>
  );
}
