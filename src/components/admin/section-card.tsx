import type { ReactNode } from 'react';

import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { cn } from '@/lib/utils';

/** A titled card for one block of a page; `flush` lets a table or list run edge to edge. */
export function SectionCard({
  title,
  description,
  action,
  children,
  flush = false,
  className,
  id,
}: {
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  flush?: boolean;
  className?: string;
  id?: string;
}) {
  return (
    <Card id={id} className={cn('gap-4', flush && 'pb-0', className)}>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        {description ? <CardDescription>{description}</CardDescription> : null}
        {action ? <CardAction>{action}</CardAction> : null}
      </CardHeader>
      <CardContent className={cn(flush && 'px-0 [&_[data-slot=table-container]]:border-t')}>
        {children}
      </CardContent>
    </Card>
  );
}

/** Classes for a quiet "View all →" link in a card's action slot. */
export const cardLinkClass = 'text-sm text-muted-foreground hover:text-foreground hover:underline';
