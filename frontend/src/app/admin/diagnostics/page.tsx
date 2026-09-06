'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import OrdersQueueBoard from '@/components/diagnostics/OrdersQueueBoard';
import { Activity } from 'lucide-react';

export default function AdminDiagnosticsPage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><Activity className="h-6 w-6 text-primary" /> Ø¥Ø¯Ø§Ø±Ø© Ø§Ù„ØªØ´Ø®ÙŠØµ</h1>
          <p className="text-muted-foreground mt-1 text-sm">Ù…ØªØ§Ø¨Ø¹Ø© ÙƒØ§Ù…Ù„Ø© Ù„Ø·Ù„Ø¨Ø§Øª Ø§Ù„Ù…Ø®ØªØ¨Ø± ÙˆØ§Ù„Ø£Ø´Ø¹Ø© â€” Ø§Ù„ÙÙˆØªØ±Ø© Ù…Ù† ØµÙØ­Ø© Ø§Ù„ÙÙˆØ§ØªÙŠØ±</p>
        </div>
        <OrdersQueueBoard domain="all" basePath="/lab/orders" />
      </div>
    </DashboardLayout>
  );
}
