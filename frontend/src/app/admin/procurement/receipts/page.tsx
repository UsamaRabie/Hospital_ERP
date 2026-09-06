'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import GoodsReceiptManager from '@/components/inventory/GoodsReceiptManager';
import { PackageCheck } from 'lucide-react';

export default function ReceiptsPage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'procurement_officer', 'pharmacist']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><PackageCheck className="h-6 w-6 text-primary" /> Ø§Ø³ØªÙ„Ø§Ù… Ø§Ù„Ø¨Ø¶Ø§Ø¦Ø¹</h1>
          <p className="text-muted-foreground mt-1 text-sm">ØªØ³Ø¬ÙŠÙ„ ÙˆØ§Ø³ØªÙ„Ø§Ù… Ù…Ø´ØªØ±ÙŠØ§Øª Ø§Ù„Ù…Ø®Ø²ÙˆÙ†</p>
        </div>
        <GoodsReceiptManager />
      </div>
    </DashboardLayout>
  );
}
