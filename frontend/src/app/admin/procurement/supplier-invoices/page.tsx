'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import SupplierInvoiceManager from '@/components/procurement/SupplierInvoiceManager';
import { FileText } from 'lucide-react';

export default function SupplierInvoicesPage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'procurement_officer', 'accountant']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><FileText className="h-6 w-6 text-primary" /> ÙÙˆØ§ØªÙŠØ± Ø§Ù„Ù…ÙˆØ±Ø¯ÙŠÙ†</h1>
          <p className="text-muted-foreground mt-1 text-sm">Ø¥Ø¯Ø§Ø±Ø© ÙÙˆØ§ØªÙŠØ± Ø§Ù„Ù…ÙˆØ±Ø¯ÙŠÙ† ÙˆÙ…Ø·Ø§Ø¨Ù‚ØªÙ‡Ø§</p>
        </div>
        <SupplierInvoiceManager />
      </div>
    </DashboardLayout>
  );
}
