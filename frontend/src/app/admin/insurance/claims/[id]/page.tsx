'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import ClaimDetail from '@/components/insurance/ClaimDetail';
import { useParams } from 'next/navigation';

export default function ClaimDetailPage() {
  const params = useParams();
  const id = params.id as string;

  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'admin', 'insurance_officer', 'accountant']}>
      <div className="space-y-6">
        <ClaimDetail claimId={id} />
      </div>
    </DashboardLayout>
  );
}
