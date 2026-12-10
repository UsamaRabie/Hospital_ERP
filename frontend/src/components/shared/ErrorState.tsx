'use client';

import { AlertTriangle } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';

/* Shown when a screen's data request failed. A failed request must never look
   like an empty screen: the operator needs to know the numbers are missing, not
   zero, and needs a way to ask again without reloading the whole page. */
export default function ErrorState({
  message,
  onRetry,
  title = 'تعذر تحميل البيانات',
}: {
  message?: string;
  onRetry: () => void;
  title?: string;
}) {
  return (
    <Card className="border-destructive/40 bg-destructive/5">
      <CardContent className="p-8 text-center space-y-3">
        <AlertTriangle className="h-7 w-7 text-destructive mx-auto" />
        <p className="font-semibold">{title}</p>
        {message ? <p className="text-sm text-muted-foreground">{message}</p> : null}
        <p className="text-xs text-muted-foreground">الأرقام غير معروضة الآن — ليست صفراً.</p>
        <Button size="sm" variant="outline" onClick={onRetry}>إعادة المحاولة</Button>
      </CardContent>
    </Card>
  );
}
