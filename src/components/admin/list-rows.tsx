import type { ReactNode } from 'react';

import { cn } from '@/lib/utils';

/** A divided list for a flush SectionCard: main content left, quiet meta right. */
export function ListRows({ children, className }: { children: ReactNode; className?: string }) {
  return <ul className={cn('divide-y border-t text-sm', className)}>{children}</ul>;
}

export function ListRow({
  children,
  meta,
  top = false,
}: {
  children: ReactNode;
  meta?: ReactNode;
  /** Align to the top, for rows with long text. */
  top?: boolean;
}) {
  return (
    <li
      className={cn(
        'flex flex-wrap justify-between gap-x-4 gap-y-1 px-6 py-3',
        top ? 'items-start' : 'items-center',
      )}
    >
      <div className="min-w-0 flex-1">{children}</div>
      {meta ? (
        <div className="flex shrink-0 flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
          {meta}
        </div>
      ) : null}
    </li>
  );
}

/** The pager under a flush card's list or table. */
export function CardFooterPager({ children }: { children: ReactNode }) {
  return <div className="border-t px-6 py-3">{children}</div>;
}

/** Small muted secondary line under a row's main text. */
export function SubLine({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cn('block text-xs text-muted-foreground', className)}>{children}</span>;
}

/** Chips for a list of words (goals, never-include terms). */
export function Tags({
  items,
  tone = 'neutral',
}: {
  items: readonly string[];
  tone?: 'neutral' | 'danger';
}) {
  return (
    <span className="flex flex-wrap gap-1">
      {items.map((item, i) => (
        <span
          key={`${item}-${i}`}
          className={cn(
            'rounded-md px-1.5 py-0.5 text-xs',
            tone === 'danger' ? 'bg-destructive/10 text-destructive' : 'bg-muted',
          )}
        >
          {item}
        </span>
      ))}
    </span>
  );
}
