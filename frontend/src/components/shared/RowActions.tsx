import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/* The actions column of every list table.
   Buttons stay on one line, spaced the same way, and the group is anchored to
   the end of the cell. Every row therefore has the same height and the action
   that every row carries (open / view / details) lands in the same place on
   every row, whatever combination of other actions that row offers. */
export default function RowActions({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('flex items-center justify-end gap-1.5 whitespace-nowrap', className)}>
      {children}
    </div>
  );
}
