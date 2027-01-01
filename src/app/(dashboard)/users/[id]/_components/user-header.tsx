'use client';

import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';

import { Avatar } from '@/components/admin/avatar';
import { CopyButton } from '@/components/admin/copy-button';
import { PlanBadge } from '@/components/admin/display';
import { SendMessageButton } from '@/components/admin/message-dialog';
import { Badge } from '@/components/ui/badge';
import type { PlanStatus } from '@/lib/plan';
import { cn } from '@/lib/utils';

/** Back link, who she is, her plan, and the Overview / Shared data tabs: on both user pages. */
export function UserHeader({
  id,
  name,
  email,
  plan,
  onboarded,
  anonymous = false,
  active,
  copyId = false,
}: {
  id: string;
  name: string | null;
  email: string | null;
  plan: PlanStatus;
  onboarded: boolean;
  anonymous?: boolean;
  active: 'overview' | 'data';
  copyId?: boolean;
}) {
  const displayName = name?.trim() || email || 'No name';
  return (
    <div className="grid gap-4">
      <Link
        href="/users"
        className="flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" />
        All users
      </Link>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3">
          <Avatar name={name} email={email} className="size-12 text-base" />
          <div className="grid min-w-0 gap-0.5">
            <h1 className="truncate text-2xl font-semibold tracking-tight">{displayName}</h1>
            <div className="flex flex-wrap items-center gap-x-3 text-sm text-muted-foreground">
              {email ? <span>{email}</span> : null}
              <span className="font-mono text-xs">{id}</span>
              {copyId ? <CopyButton value={id} label="Copy id" /> : null}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <PlanBadge plan={plan} />
          {onboarded ? (
            <Badge variant="secondary">Onboarded</Badge>
          ) : (
            <Badge variant="outline">Onboarding in progress</Badge>
          )}
          {anonymous ? <Badge variant="outline">Legacy anonymous</Badge> : null}
          <SendMessageButton
            label="Send notification"
            audience={{ kind: 'users', ids: [id], label: displayName }}
          />
        </div>
      </div>
      <UserTabs id={id} active={active} />
    </div>
  );
}

function UserTabs({ id, active }: { id: string; active: 'overview' | 'data' }) {
  const tabs = [
    { key: 'overview', href: `/users/${id}`, label: 'Overview' },
    { key: 'data', href: `/users/${id}/data`, label: 'Shared data' },
  ] as const;
  return (
    <nav
      aria-label="User sections"
      className="inline-flex h-9 w-fit items-center rounded-lg bg-muted p-[3px] text-muted-foreground"
    >
      {tabs.map((tab) => (
        <Link
          key={tab.key}
          href={tab.href}
          aria-current={tab.key === active ? 'page' : undefined}
          className={cn(
            'inline-flex h-full items-center rounded-md px-3 text-sm font-medium transition-colors hover:text-foreground',
            tab.key === active && 'bg-background text-foreground shadow-sm',
          )}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}

/** A small "label: value" pair for compact stat rows. */
export function MiniStat({ value, label }: { value: ReactNode; label: string }) {
  return (
    <div className="grid gap-0.5">
      <span className="text-xl font-semibold tabular-nums">{value}</span>
      <span className="text-xs text-muted-foreground">{label}</span>
    </div>
  );
}
