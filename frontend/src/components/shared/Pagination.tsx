'use client';

import { Button } from '@/components/ui/button';

export interface PaginationState {
  page: number;
  pages: number;
  total: number;
}

/**
 * Shared pagination control for list pages.
 * Renders nothing when there is only one page.
 */
export default function Pagination({
  page,
  pages,
  total,
  label = 'عنصر',
  onChange,
}: PaginationState & { label?: string; onChange: (page: number) => void }) {
  if (pages <= 1) return null;

  return (
    <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-4">
      <p className="text-sm text-muted-foreground">
        صفحة {page} من {pages} — {total} {label}
      </p>
      <div className="flex gap-2">
        <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => onChange(page - 1)}>
          السابق
        </Button>
        <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => onChange(page + 1)}>
          التالي
        </Button>
      </div>
    </div>
  );
}
