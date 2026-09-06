'use client';

import { DashboardLayout } from '@/components/shared/DashboardLayout';
import EvaluationManager from '@/components/procurement/EvaluationManager';
import { Star } from 'lucide-react';

export default function EvaluationsPage() {
  return (
    <DashboardLayout allowedRoles={['hospital_admin', 'procurement_officer', 'accountant']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><Star className="h-6 w-6 text-primary" /> ØªÙ‚ÙŠÙŠÙ… Ø§Ù„Ù…ÙˆØ±Ø¯ÙŠÙ†</h1>
          <p className="text-muted-foreground mt-1 text-sm">ØªÙ‚ÙŠÙŠÙ… Ø£Ø¯Ø§Ø¡ Ø§Ù„Ù…ÙˆØ±Ø¯ÙŠÙ† Ø¨Ù†Ø§Ø¡Ù‹ Ø¹Ù„Ù‰ Ù…Ù‚Ø§ÙŠÙŠØ³ Ù…ØªØ¹Ø¯Ø¯Ø©</p>
        </div>
        <EvaluationManager />
      </div>
    </DashboardLayout>
  );
}
