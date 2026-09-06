'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import LowStockAlertsBoard from '@/components/inventory/LowStockAlertsBoard';
import { AlertTriangle } from 'lucide-react';

export default function AlertsPage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'inventory_manager', 'pharmacist']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><AlertTriangle className="h-6 w-6 text-primary" /> ØªÙ†Ø¨ÙŠÙ‡Ø§Øª Ø§Ù„Ù…Ø®Ø²ÙˆÙ†</h1>
          <p className="text-muted-foreground mt-1 text-sm">Ø§Ù„Ø¹Ù†Ø§ØµØ± Ù…Ù†Ø®ÙØ¶Ø© Ø§Ù„Ù…Ø®Ø²ÙˆÙ† ÙˆØ§Ù„Ù‚Ø±Ø¨Ø© Ù…Ù† Ø§Ù„Ø§Ù†ØªÙ‡Ø§Ø¡</p>
        </div>
        <LowStockAlertsBoard />
      </div>
    </DashboardLayout>
  );
}
