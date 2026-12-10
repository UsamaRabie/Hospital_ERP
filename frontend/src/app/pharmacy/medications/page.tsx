'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import MedicationCatalog from '@/components/pharmacy/MedicationCatalog';
import { Pill } from 'lucide-react';

export default function PharmacyMedicationsPage() {
  return (
    <DashboardLayout
      allowedRoles={[
        'hospital_admin',
        'pharmacist',
        'doctor',
        'nurse',
        'inventory_manager',
        'procurement_officer',
      ]}
    >
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <Pill className="h-6 w-6 text-primary" /> كتالوج الأدوية
          </h1>
          <p className="text-muted-foreground mt-1 text-sm">
            دليل الأدوية الذي تُبنى عليه الروشتات وعمليات الصرف
          </p>
        </div>
        <MedicationCatalog />
      </div>
    </DashboardLayout>
  );
}
