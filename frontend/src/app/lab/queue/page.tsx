'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import OrdersQueueBoard from '@/components/diagnostics/OrdersQueueBoard';
import { FlaskConical } from 'lucide-react';

export default function LabQueuePage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'lab_technician']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><FlaskConical className="h-6 w-6 text-primary" /> Ù‚Ø§Ø¦Ù…Ø© Ø§Ù†ØªØ¸Ø§Ø± Ø§Ù„Ù…Ø®ØªØ¨Ø±</h1>
          <p className="text-muted-foreground mt-1 text-sm">Ø§Ø³ØªÙ‚Ø¨Ø§Ù„ Ø§Ù„Ø·Ù„Ø¨Ø§ØªØŒ ØªØ³Ø¬ÙŠÙ„ Ø§Ù„Ø¹ÙŠÙ†Ø§ØªØŒ Ø§Ù„ØªÙ†ÙÙŠØ° ÙˆØ¥Ø¯Ø®Ø§Ù„ Ø§Ù„Ù†ØªØ§Ø¦Ø¬</p>
        </div>
        <OrdersQueueBoard domain="lab" basePath="/lab/orders" />
      </div>
    </DashboardLayout>
  );
}
