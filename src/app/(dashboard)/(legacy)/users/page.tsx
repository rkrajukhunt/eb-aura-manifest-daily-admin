import type { Metadata } from 'next';
import Link from 'next/link';

import { AutoSubmitForm } from '@/components/client';
import { Pagination } from '@/components/pagination';
import {
  ActionLabel,
  Badge,
  Card,
  EmptyState,
  PageHeader,
  PlanBadge,
  Time,
  UserCell,
} from '@/components/ui';
import { requireAdmin } from '@/lib/auth';
import { appVersionLabel, DEVICE_PLATFORMS, PLATFORM_LABELS, platformLabel } from '@/lib/devices';
import { formatDate, formatNumber } from '@/lib/format';
import {
  ACTIVE_WINDOW_LABELS,
  ACTIVE_WINDOWS,
  parseUserListParams,
  USER_SORT_LABELS,
  USER_SORTS,
  withParams,
  type RawSearchParams,
  type UserListParams,
} from '@/lib/params';
import { PLAN_LABELS, PLAN_STATUSES } from '@/lib/plan';
import { listUsers } from '@/lib/queries';

export const metadata: Metadata = { title: 'Users' };

const PROVIDER_LABELS: Record<string, string> = {
  google: 'Google',
  apple: 'Apple',
  email: 'Email',
  anonymous: 'Anonymous',
};

const QUICK_FILTERS: {
  label: string;
  changes: Partial<Record<keyof UserListParams, string | undefined>>;
}[] = [
  {
    label: 'Everyone',
    changes: {
      active: undefined,
      plan: undefined,
      onboarding: undefined,
      platform: undefined,
      appBelow: undefined,
    },
  },
  { label: 'Active · 24h', changes: { active: '24h' } },
  { label: 'Active · 7d', changes: { active: '7d' } },
  { label: 'Inactive 30d+', changes: { active: 'dormant' } },
  { label: 'Premium', changes: { plan: 'premium' } },
  { label: 'Trial', changes: { plan: 'trial' } },
  { label: 'Onboarding incomplete', changes: { onboarding: 'incomplete' } },
  { label: 'iOS', changes: { platform: 'ios' } },
  { label: 'Android', changes: { platform: 'android' } },
];

function urlParams(params: UserListParams) {
  return {
    q: params.q || undefined,
    active: params.active === 'all' ? undefined : params.active,
    plan: params.plan === 'all' ? undefined : params.plan,
    onboarding: params.onboarding === 'all' ? undefined : params.onboarding,
    sort: params.sort === 'last_active' ? undefined : params.sort,
    platform: params.platform === 'all' ? undefined : params.platform,
    below: params.appBelow ?? undefined,
  };
}

export default async function UsersPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  await requireAdmin();
  const params = parseUserListParams(await searchParams);
  const list = await listUsers(params);
  const now = Date.parse(list.generatedAt);
  const current = urlParams(params);
  const filtered = Boolean(
    params.q ||
    params.active !== 'all' ||
    params.plan !== 'all' ||
    params.onboarding !== 'all' ||
    params.platform !== 'all' ||
    params.appBelow,
  );

  return (
    <>
      <PageHeader
        title="Users"
        subtitle={
          filtered
            ? `${formatNumber(list.total)} matching`
            : `${formatNumber(list.total)} accounts · sorted by ${USER_SORT_LABELS[params.sort].toLowerCase()}`
        }
      />

      <nav className="chips" aria-label="Quick filters">
        {QUICK_FILTERS.map((filter) => {
          const { appBelow, ...changes } = filter.changes;
          const target = {
            ...current,
            ...changes,
            ...('appBelow' in filter.changes ? { below: appBelow } : {}),
          };
          const active =
            filter.label === 'Everyone'
              ? !current.active &&
                !current.plan &&
                !current.onboarding &&
                !current.platform &&
                !current.below
              : Object.entries(changes).every(
                  ([key, value]) => current[key as keyof typeof current] === value,
                );
          return (
            <Link
              key={filter.label}
              href={`/users${withParams(target, {})}`}
              className={`chip${active ? ' chip-active' : ''}`}
              aria-current={active ? 'true' : undefined}
            >
              {filter.label}
            </Link>
          );
        })}
      </nav>

      <Card flush>
        <AutoSubmitForm action="/users" className="filters">
          <label className="field field-grow">
            <span className="field-label">Search</span>
            <input
              className="input"
              type="search"
              name="q"
              defaultValue={params.q}
              placeholder="Name, email or user id"
              autoComplete="off"
            />
          </label>
          <label className="field">
            <span className="field-label">Activity</span>
            <select className="input" name="active" defaultValue={params.active}>
              {ACTIVE_WINDOWS.map((value) => (
                <option key={value} value={value}>
                  {ACTIVE_WINDOW_LABELS[value]}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span className="field-label">Plan</span>
            <select className="input" name="plan" defaultValue={params.plan}>
              <option value="all">All plans</option>
              {PLAN_STATUSES.map((plan) => (
                <option key={plan} value={plan}>
                  {PLAN_LABELS[plan]}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span className="field-label">Onboarding</span>
            <select className="input" name="onboarding" defaultValue={params.onboarding}>
              <option value="all">Any</option>
              <option value="complete">Finished</option>
              <option value="incomplete">Not finished</option>
            </select>
          </label>
          <label className="field">
            <span className="field-label">Platform</span>
            <select className="input" name="platform" defaultValue={params.platform}>
              <option value="all">Any</option>
              {DEVICE_PLATFORMS.map((platform) => (
                <option key={platform} value={platform}>
                  {PLATFORM_LABELS[platform]}
                </option>
              ))}
              <option value="none">No device info yet</option>
            </select>
          </label>
          <label className="field">
            <span className="field-label">App below</span>
            <input
              className="input"
              type="text"
              name="below"
              defaultValue={params.appBelow ?? ''}
              placeholder="e.g. 1.0.5"
              inputMode="decimal"
              autoComplete="off"
              size={8}
            />
          </label>
          <label className="field">
            <span className="field-label">Sort</span>
            <select className="input" name="sort" defaultValue={params.sort}>
              {USER_SORTS.map((sort) => (
                <option key={sort} value={sort}>
                  {USER_SORT_LABELS[sort]}
                </option>
              ))}
            </select>
          </label>
          <div className="filters-actions">
            <button type="submit" className="button button-primary">
              Apply
            </button>
            {filtered && (
              <Link href="/users" className="button button-ghost">
                Reset
              </Link>
            )}
          </div>
        </AutoSubmitForm>

        {list.rows.length === 0 && list.total > 0 ? (
          <EmptyState title="This page is past the end of the list">
            <Link href={`/users${withParams(current, {})}`} className="link">
              Back to the first page
            </Link>
          </EmptyState>
        ) : list.rows.length === 0 ? (
          <EmptyState title="No users match these filters">
            Try a wider activity window or clear the search.
          </EmptyState>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">User</th>
                  <th scope="col">Last active</th>
                  <th scope="col">Last action</th>
                  <th scope="col">Plan</th>
                  <th scope="col">Onboarding</th>
                  <th scope="col">Device</th>
                  <th scope="col">Signed up</th>
                  <th scope="col">Sign-in</th>
                </tr>
              </thead>
              <tbody>
                {list.rows.map((user) => (
                  <tr key={user.id}>
                    <td>
                      <UserCell
                        id={user.id}
                        name={user.name}
                        email={user.email}
                        anonymous={user.is_anonymous}
                      />
                    </td>
                    <td className="nowrap">
                      <Time iso={user.last_active_at} timeZone={list.timeZone} now={now} />
                    </td>
                    <td>
                      {user.last_action ? (
                        <ActionLabel action={user.last_action} detail={user.last_action_detail} />
                      ) : (
                        <span className="muted">—</span>
                      )}
                    </td>
                    <td>
                      <PlanBadge plan={user.plan} />
                      {user.will_renew === false &&
                        (user.plan === 'premium' || user.plan === 'trial') && (
                          <Badge tone="danger" title="Auto-renew is off">
                            ends
                          </Badge>
                        )}
                    </td>
                    <td>
                      {user.onboarding_completed_at ? (
                        <Badge tone="success">Done</Badge>
                      ) : (
                        <Badge tone="neutral">In progress</Badge>
                      )}
                    </td>
                    <td className="nowrap">
                      {user.device_platform ? (
                        <span title={user.device_model ?? undefined}>
                          {platformLabel(user.device_platform)}
                          <span className="muted small block">
                            {appVersionLabel(user.app_version, user.app_build)}
                          </span>
                        </span>
                      ) : (
                        <span className="muted">—</span>
                      )}
                    </td>
                    <td className="nowrap muted">{formatDate(user.created_at, list.timeZone)}</td>
                    <td className="nowrap muted">
                      {user.is_anonymous
                        ? 'Anonymous'
                        : (PROVIDER_LABELS[user.provider ?? ''] ?? user.provider ?? '—')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <Pagination
          page={params.page}
          pageSize={list.pageSize}
          total={list.total}
          basePath="/users"
          params={current}
        />
      </Card>
    </>
  );
}
