'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import PurchaseOrderManager from '@/components/inventory/PurchaseOrderManager';
import { FileText } from 'lucide-react';

export default function OrdersPage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'procurement_officer']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><FileText className="h-6 w-6 text-primary" /> Ø£ÙˆØ§Ù…Ø± Ø§Ù„Ø´Ø±Ø§Ø¡</h1>
          <p className="text-muted-foreground mt-1 text-sm">Ø¥Ø¯Ø§Ø±Ø© Ø£ÙˆØ§Ù…Ø± Ø§Ù„Ø´Ø±Ø§Ø¡ ÙˆØ§Ù„Ø§Ø³ØªÙ„Ø§Ù…</p>
        </div>
        <PurchaseOrderManager />
      </div>
    </DashboardLayout>
  );
}
