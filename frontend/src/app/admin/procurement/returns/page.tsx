'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import PurchaseReturnManager from '@/components/procurement/PurchaseReturnManager';
import { PackageX } from 'lucide-react';

export default function ReturnsPage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'procurement_officer', 'accountant']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><PackageX className="h-6 w-6 text-primary" /> Ù…Ø±ØªØ¬Ø¹Ø§Øª Ø§Ù„Ø´Ø±Ø§Ø¡</h1>
          <p className="text-muted-foreground mt-1 text-sm">Ø¥Ø¯Ø§Ø±Ø© Ù…Ø±ØªØ¬Ø¹Ø§Øª Ø§Ù„Ù…Ø´ØªØ±ÙŠØ§Øª Ø¥Ù„Ù‰ Ø§Ù„Ù…ÙˆØ±Ø¯ÙŠÙ†</p>
        </div>
        <PurchaseReturnManager />
      </div>
    </DashboardLayout>
  );
}
