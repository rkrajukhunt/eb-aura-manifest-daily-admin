import Link from 'next/link';
import type { ReactNode } from 'react';

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { cn } from '@/lib/utils';

/** One headline number with a label and a quiet line of context; optionally a link. */
export function StatCard({
  label,
  value,
  hint,
  href,
  onSelect,
  active = false,
  className,
}: {
  label: ReactNode;
  value: ReactNode;
  hint?: ReactNode;
  href?: string;
  /** Makes the card a button (a filter tile); `active` marks the current one. */
  onSelect?: () => void;
  active?: boolean;
  className?: string;
}) {
  const interactive = Boolean(href || onSelect);
  const card = (
    <Card
      className={cn(
        'h-full gap-2 py-4',
        interactive &&
          'transition-colors group-hover:border-foreground/20 group-hover:bg-accent/40',
        active && 'border-foreground/40 ring-1 ring-foreground/10',
        className,
      )}
    >
      <CardHeader className="px-4">
        <CardDescription>{label}</CardDescription>
        <CardTitle className="text-2xl font-semibold tabular-nums">{value}</CardTitle>
      </CardHeader>
      {hint ? (
        <CardContent className="px-4 text-xs text-muted-foreground">{hint}</CardContent>
      ) : null}
    </Card>
  );
  if (onSelect) {
    return (
      <button
        type="button"
        onClick={onSelect}
        aria-pressed={active}
        className="group block rounded-xl text-left focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
      >
        {card}
      </button>
    );
  }
  return href ? (
    <Link
      href={href}
      className="group block rounded-xl focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
    >
      {card}
    </Link>
  ) : (
    card
  );
}

/** A responsive row of stat cards. */
export function StatGrid({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn('grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4', className)}>
      {children}
    </div>
  );
}
