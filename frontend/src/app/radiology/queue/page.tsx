'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import OrdersQueueBoard from '@/components/diagnostics/OrdersQueueBoard';
import { ScanLine } from 'lucide-react';

export default function RadiologyQueuePage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'radiology_technician']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><ScanLine className="h-6 w-6 text-primary" /> Ù‚Ø§Ø¦Ù…Ø© Ø§Ù†ØªØ¸Ø§Ø± Ø§Ù„Ø£Ø´Ø¹Ø©</h1>
          <p className="text-muted-foreground mt-1 text-sm">Ø§Ø³ØªÙ‚Ø¨Ø§Ù„ Ø§Ù„Ø·Ù„Ø¨Ø§ØªØŒ Ø§Ù„ØªÙ†ÙÙŠØ°ØŒ ÙˆÙƒØªØ§Ø¨Ø© Ø§Ù„ØªÙ‚Ø§Ø±ÙŠØ± Ø§Ù„Ø¥Ø´Ø¹Ø§Ø¹ÙŠØ©</p>
        </div>
        <OrdersQueueBoard domain="radiology" basePath="/radiology/orders" />
      </div>
    </DashboardLayout>
  );
}
