import Link from 'next/link';
import type { ReactNode } from 'react';

import { Badge } from '@/components/ui/badge';
import { describeAction, actionInfo } from '@/lib/activity';
import { formatDateTime, relativeTime } from '@/lib/format';
import { PLAN_LABELS, type PlanStatus } from '@/lib/plan';
import { cn } from '@/lib/utils';

import { Avatar } from './avatar';
import { CopyButton } from './copy-button';

/** Relative time, with the exact moment (in the admin's zone) on hover. */
export function Time({
  iso,
  timeZone,
  now,
  fallback = 'never',
}: {
  iso: string | null;
  timeZone: string;
  now: number;
  fallback?: string;
}) {
  if (!iso) return <span className="text-muted-foreground">{fallback}</span>;
  return (
    <time dateTime={iso} title={`${formatDateTime(iso, timeZone)} (${timeZone})`}>
      {relativeTime(iso, now)}
    </time>
  );
}

const PLAN_VARIANT: Record<PlanStatus, 'default' | 'secondary' | 'outline'> = {
  premium: 'default',
  trial: 'secondary',
  lapsed: 'outline',
  free: 'outline',
  test: 'secondary',
};

export function PlanBadge({ plan }: { plan: PlanStatus }) {
  return <Badge variant={PLAN_VARIANT[plan]}>{PLAN_LABELS[plan]}</Badge>;
}

/** What someone did; system events (pushes, subscription syncs, store billing) are dimmed. */
export function ActionLabel({ action, detail }: { action: string; detail: string | null }) {
  const info = actionInfo(action);
  return (
    <span className={cn(info.system && 'text-muted-foreground')}>
      {describeAction(action, detail)}
    </span>
  );
}

/** Avatar, name and email, linking to the user page. */
export function UserCell({
  id,
  name,
  email,
  deleted,
  anonymous,
}: {
  id: string;
  name: string | null;
  email: string | null;
  deleted?: boolean;
  anonymous?: boolean;
}) {
  if (deleted) {
    return (
      <span className="flex items-center gap-2">
        <Avatar name={null} email={null} />
        <span className="grid leading-tight">
          <span className="text-muted-foreground">Deleted account</span>
          <span className="font-mono text-xs text-muted-foreground">{id.slice(0, 8)}</span>
        </span>
      </span>
    );
  }
  const href = `/users/${id}`;
  // The email sits outside the link so it can be selected and copied.
  return (
    <span className="flex min-w-0 items-center gap-2">
      <Link href={href} tabIndex={-1} aria-hidden className="shrink-0">
        <Avatar name={name} email={email} />
      </Link>
      <span className="grid min-w-0 leading-tight">
        <Link
          href={href}
          className="flex items-center gap-1.5 truncate font-medium hover:underline"
        >
          {name?.trim() || <span className="text-muted-foreground">No name</span>}
          {anonymous ? (
            <Badge variant="outline" title="Legacy anonymous account">
              anon
            </Badge>
          ) : null}
        </Link>
        <span className="group/email flex min-w-0 items-center gap-0.5 text-xs text-muted-foreground">
          {email ? (
            <>
              <span className="truncate select-text">{email}</span>
              <CopyButton
                value={email}
                label="Copy email"
                iconOnly
                className="shrink-0 opacity-0 group-hover/email:opacity-100 focus-visible:opacity-100"
              />
            </>
          ) : (
            <span className="font-mono select-text">{id.slice(0, 8)}</span>
          )}
        </span>
      </span>
    </span>
  );
}

/** Label / value rows for profile facts. */
export function KeyValues({ items }: { items: { label: string; value: ReactNode }[] }) {
  return (
    <dl className="grid gap-2 text-sm">
      {items.map((item) => (
        <div key={item.label} className="grid grid-cols-[minmax(0,10rem)_1fr] gap-4">
          <dt className="text-muted-foreground">{item.label}</dt>
          <dd className="min-w-0">
            {item.value ?? <span className="text-muted-foreground">—</span>}
          </dd>
        </div>
      ))}
    </dl>
  );
}
