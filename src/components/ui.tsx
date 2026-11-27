import Link from 'next/link';
import type { ReactNode } from 'react';

import { describeAction, actionInfo, type ActionGroup } from '@/lib/activity';
import { formatDateTime, initials, relativeTime } from '@/lib/format';
import { PLAN_LABELS, type PlanStatus } from '@/lib/plan';

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="page-header">
      <div>
        <h1 className="page-title">{title}</h1>
        {subtitle && <p className="page-subtitle">{subtitle}</p>}
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </header>
  );
}

export function Card({
  title,
  description,
  action,
  children,
  flush,
  className,
  id,
}: {
  /** Anchor for links that land on this card (e.g. a list's pager). */
  id?: string;
  title?: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  /** No inner padding — for tables and lists that run edge to edge. */
  flush?: boolean;
  className?: string;
}) {
  return (
    <section id={id} className={['card', className].filter(Boolean).join(' ')}>
      {(title || action) && (
        <div className="card-head">
          <div>
            {title && <h2 className="card-title">{title}</h2>}
            {description && <p className="card-description">{description}</p>}
          </div>
          {action}
        </div>
      )}
      <div className={flush ? 'card-body card-body-flush' : 'card-body'}>{children}</div>
    </section>
  );
}

export function StatCard({
  label,
  value,
  hint,
  tone = 'default',
  href,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  tone?: 'default' | 'ember' | 'gold';
  href?: string;
}) {
  const body = (
    <>
      <span className="stat-label">{label}</span>
      <span className="stat-value">{value}</span>
      {hint && <span className="stat-hint">{hint}</span>}
    </>
  );
  const className = `stat stat-${tone}${href ? ' stat-link' : ''}`;
  return href ? (
    <Link href={href} className={className}>
      {body}
    </Link>
  ) : (
    <div className={className}>{body}</div>
  );
}

export function PlanBadge({ plan }: { plan: PlanStatus }) {
  return <span className={`badge badge-plan-${plan}`}>{PLAN_LABELS[plan]}</span>;
}

export function Badge({
  children,
  tone = 'neutral',
  title,
}: {
  children: ReactNode;
  tone?: 'neutral' | 'ember' | 'olive' | 'danger' | 'success';
  title?: string;
}) {
  return (
    <span className={`badge badge-${tone}`} title={title}>
      {children}
    </span>
  );
}

export function Avatar({
  name,
  email,
  size = 'md',
}: {
  name: string | null;
  email: string | null;
  size?: 'sm' | 'md' | 'lg';
}) {
  return (
    <span className={`avatar avatar-${size}`} aria-hidden>
      {initials(name, email)}
    </span>
  );
}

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
  if (!iso) return <span className="muted">{fallback}</span>;
  return (
    <time dateTime={iso} title={`${formatDateTime(iso, timeZone)} (${timeZone})`}>
      {relativeTime(iso, now)}
    </time>
  );
}

const GROUP_GLYPH: Record<ActionGroup, string> = {
  account: '●',
  onboarding: '◆',
  profile: '✎',
  generation: '✦',
  listening: '♪',
  affirmations: '❋',
  gratitude: '♡',
  notifications: '◉',
  billing: '$',
};

export function ActionLabel({ action, detail }: { action: string; detail: string | null }) {
  const info = actionInfo(action);
  return (
    <span className={`action action-${info.group}${info.system ? ' action-system' : ''}`}>
      <span className="action-glyph" aria-hidden>
        {GROUP_GLYPH[info.group]}
      </span>
      <span>{describeAction(action, detail)}</span>
    </span>
  );
}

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
      <span className="user-cell">
        <Avatar name={null} email={null} size="sm" />
        <span className="user-cell-text">
          <span className="user-name muted">Deleted account</span>
          <span className="user-email mono">{id.slice(0, 8)}</span>
        </span>
      </span>
    );
  }
  return (
    <Link href={`/users/${id}`} className="user-cell">
      <Avatar name={name} email={email} size="sm" />
      <span className="user-cell-text">
        <span className="user-name">
          {name?.trim() || <span className="muted">No name</span>}
          {anonymous && (
            <Badge tone="olive" title="Legacy anonymous account">
              anon
            </Badge>
          )}
        </span>
        <span className="user-email">
          {email ?? <span className="mono">{id.slice(0, 8)}</span>}
        </span>
      </span>
    </Link>
  );
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <p className="empty-title">{title}</p>
      {children && <p className="muted">{children}</p>}
    </div>
  );
}

export function KeyValues({ items }: { items: { label: string; value: ReactNode }[] }) {
  return (
    <dl className="kv">
      {items.map((item) => (
        <div key={item.label} className="kv-row">
          <dt>{item.label}</dt>
          <dd>{item.value ?? <span className="muted">—</span>}</dd>
        </div>
      ))}
    </dl>
  );
}
