import type { Metadata } from 'next';
import Link from 'next/link';

import { Pagination } from '@/components/pagination';
import { Badge, Card, EmptyState, PageHeader, Time } from '@/components/ui';
import { AdminApiError, adminApiState, listTestUsers } from '@/lib/admin-api';
import { requireAdmin } from '@/lib/auth';
import { getAdminActions } from '@/lib/queries';
import {
  CANDIDATE_FILTERS,
  CANDIDATE_PAGE_SIZE,
  FILTER_LABELS,
  parseTestUserParams,
  type CandidateList,
} from '@/lib/test-users';
import type { RawSearchParams } from '@/lib/params';

import { MarkInternalForm } from './mark-internal-form';
import { TestUsersTool } from './test-users-tool';

export const metadata: Metadata = { title: 'Test users' };

const ACTION_LABELS = {
  sandbox_delete: 'Deleted accounts',
  sandbox_reset: 'Removed sandbox purchases',
  mark_internal: 'Marked internal',
} as const;

const STATUS_TONES = {
  running: 'ember',
  completed: 'success',
  partial: 'ember',
  failed: 'danger',
} as const;

/**
 * Test & sandbox users (#62): App Review, TestFlight and Play testers, and the
 * team. Lists them, previews what would be removed, and deletes through the
 * backend — this dashboard's own database access stays read-only.
 */
export default async function TestUsersPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  await requireAdmin();
  const params = parseTestUserParams(await searchParams);
  const api = adminApiState();

  let list: CandidateList | null = null;
  let loadError: string | null = null;
  if (api.ok) {
    try {
      list = await listTestUsers(
        params.filter,
        CANDIDATE_PAGE_SIZE,
        (params.page - 1) * CANDIDATE_PAGE_SIZE,
      );
    } catch (error) {
      loadError =
        error instanceof AdminApiError ? error.message : 'The test users could not be loaded.';
    }
  }

  const audit = await getAdminActions().catch(() => null);

  return (
    <>
      <PageHeader
        title="Test users"
        subtitle="Sandbox purchases (App Review, TestFlight, Play testers) and internal accounts. Nothing is deleted without a preview and a typed confirmation."
      />

      <div className="notice config-explainer">
        <ul>
          <li>
            This list is a <strong>suggestion</strong>: a real customer who once tested can show up.
            Check each person before you delete.
          </li>
          <li>
            Real customers are protected: right before every deletion the backend asks RevenueCat,
            and anyone with a live real purchase is skipped unless they’re marked internal. If
            RevenueCat can’t be reached, non-internal users are skipped too.
          </li>
          <li>
            Deleting works exactly like “Delete account” in the app, and every run is recorded in
            the audit log below.
          </li>
        </ul>
      </div>

      {!api.ok ? (
        <div className="notice notice-warn" role="alert">
          <strong>The backend’s admin API isn’t connected.</strong>
          {api.unset ? (
            <p>
              Set <code>ADMIN_API_URL</code> (the backend’s URL) and <code>ADMIN_API_SECRET</code>{' '}
              in <code>apps/admin/.env.local</code>, set the same <code>ADMIN_API_SECRET</code> on
              the backend, and restart both. See the README, “Test users”.
            </p>
          ) : (
            <ul>
              {api.problems.map((problem) => (
                <li key={problem}>
                  <code>{problem}</code>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : loadError ? (
        <div className="notice notice-warn" role="alert">
          <strong>{loadError}</strong>
        </div>
      ) : list ? (
        <>
          <nav className="chips" aria-label="Filter">
            {CANDIDATE_FILTERS.map((filter) => (
              <Link
                key={filter}
                href={filter === 'all' ? '/test-users' : `/test-users?filter=${filter}`}
                className={`chip${params.filter === filter ? ' chip-active' : ''}`}
                aria-current={params.filter === filter ? 'true' : undefined}
              >
                {FILTER_LABELS[filter]}
              </Link>
            ))}
          </nav>

          {list.users.length === 0 ? (
            <Card>
              <EmptyState title="No test users">
                {params.page > 1
                  ? 'This page is past the end of the list.'
                  : 'Nobody has a sandbox purchase or an internal flag.'}
              </EmptyState>
            </Card>
          ) : (
            <TestUsersTool key={`${params.filter}:${params.page}`} users={list.users} />
          )}

          <Pagination
            page={params.page}
            pageSize={CANDIDATE_PAGE_SIZE}
            total={list.total}
            basePath="/test-users"
            params={{ filter: params.filter === 'all' ? undefined : params.filter }}
          />
        </>
      ) : null}

      {api.ok && (
        <Card
          title="Mark an account as internal"
          description="For the team, the App Review demo account and testers. Internal accounts count as Test in the numbers. An account with a live real purchase can’t be marked here (flag a paying team member by hand in SQL)."
        >
          <MarkInternalForm />
        </Card>
      )}

      <Card title="Audit log" description="Every run, newest first. Ids and counts only." flush>
        {audit === null ? (
          <EmptyState title="Not available yet">
            The admin_actions table is created by the backend migration{' '}
            <code>20261127020000_admin_sandbox_purge.sql</code>.
          </EmptyState>
        ) : audit.rows.length === 0 ? (
          <EmptyState title="No runs yet" />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>When</th>
                  <th>What</th>
                  <th>Who</th>
                  <th>Users</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {audit.rows.map((row) => (
                  <tr key={row.id}>
                    <td>
                      <Time
                        iso={row.startedAt}
                        timeZone={audit.timeZone}
                        now={Date.parse(audit.generatedAt)}
                      />
                    </td>
                    <td>
                      {ACTION_LABELS[row.action]}
                      <div className="muted mono">{row.id.slice(0, 8)}</div>
                    </td>
                    <td>{row.actor}</td>
                    <td>
                      {row.succeeded} ✓{row.failed > 0 ? ` · ${row.failed} ✗` : ''} of{' '}
                      {row.userCount}
                    </td>
                    <td>
                      <Badge tone={STATUS_TONES[row.status]}>{row.status}</Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
