'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import StockBalanceBoard from '@/components/inventory/StockBalanceBoard';
import { Package } from 'lucide-react';

export default function InventoryPage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'inventory_manager', 'pharmacist']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><Package className="h-6 w-6 text-primary" /> Ø¥Ø¯Ø§Ø±Ø© Ø§Ù„Ù…Ø®Ø²ÙˆÙ†</h1>
          <p className="text-muted-foreground mt-1 text-sm">Ø¹Ø±Ø¶ ÙˆØ¥Ø¯Ø§Ø±Ø© Ø£Ø±ØµØ¯Ø© Ø§Ù„Ù…Ø®Ø²ÙˆÙ†</p>
        </div>
        <StockBalanceBoard />
      </div>
    </DashboardLayout>
  );
}
