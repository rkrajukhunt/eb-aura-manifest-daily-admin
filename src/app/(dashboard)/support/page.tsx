import type { Metadata } from 'next';
import Link from 'next/link';

import { AutoRefresh, AutoSubmitForm } from '@/components/client';
import { Pagination } from '@/components/pagination';
import { Badge, Card, EmptyState, PageHeader, Time, UserCell } from '@/components/ui';
import { requireAdmin } from '@/lib/auth';
import { formatNumber } from '@/lib/format';
import { parseSupportParams, withParams, type RawSearchParams } from '@/lib/params';
import { getSupportMessages } from '@/lib/queries';

export const metadata: Metadata = { title: 'Support' };

const PLATFORM_LABELS: Record<string, string> = { ios: 'iOS', android: 'Android' };

/**
 * What people sent from the app's Settings → Support & Connect form, newest
 * first. Read-only: reply by email to the address they typed.
 */
export default async function SupportPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  await requireAdmin();
  const params = parseSupportParams(await searchParams);
  const data = await getSupportMessages(params);

  if (!data) {
    return (
      <>
        <PageHeader title="Support" />
        <div className="notice notice-warn" role="alert">
          <strong>The support_messages table doesn’t exist on this database yet.</strong>
          <p>Deploy the backend so its migration runs, then reload.</p>
        </div>
      </>
    );
  }

  const now = Date.parse(data.generatedAt);
  const urlParams = { q: params.q || undefined };

  return (
    <>
      <PageHeader
        title="Support"
        subtitle={`${formatNumber(data.lastWeek)} ${
          data.lastWeek === 1 ? 'message' : 'messages'
        } in the last 7 days · from Settings → Support & Connect in the app`}
        actions={<AutoRefresh seconds={60} />}
      />

      <Card flush>
        <AutoSubmitForm action="/support" className="filters">
          <label className="field field-grow">
            <span className="field-label">Search</span>
            <input
              className="input"
              type="search"
              name="q"
              defaultValue={params.q}
              placeholder="Message text or email"
              autoComplete="off"
            />
          </label>
          <div className="filters-actions">
            <button type="submit" className="button button-primary">
              Search
            </button>
            {params.q && (
              <Link href="/support" className="button button-ghost">
                Reset
              </Link>
            )}
          </div>
        </AutoSubmitForm>

        {data.rows.length === 0 && data.total > 0 ? (
          <EmptyState title="This page is past the end">
            <Link href={`/support${withParams(urlParams, {})}`} className="link">
              Back to the first page
            </Link>
          </EmptyState>
        ) : data.rows.length === 0 ? (
          <EmptyState title={params.q ? 'No messages match that search' : 'No messages yet'}>
            {params.q
              ? 'Try a different word or email.'
              : 'Messages sent from Settings → Support & Connect in the app appear here.'}
          </EmptyState>
        ) : (
          <ul className="list">
            {data.rows.map((row) => (
              <li key={row.id} className="list-row support-row">
                <div className="support-head">
                  <UserCell
                    id={row.user_id}
                    name={row.name}
                    email={row.account_email}
                    anonymous={row.is_anonymous}
                  />
                  <span className="support-meta muted">
                    <Time iso={row.created_at} timeZone={data.timeZone} now={now} />
                  </span>
                </div>
                <p className="support-message">{row.message}</p>
                <div className="badges">
                  {row.reply_email ? (
                    <a
                      className="badge badge-ember"
                      href={`mailto:${row.reply_email}?subject=${encodeURIComponent(
                        'Re: your message to Aura',
                      )}`}
                      title="Reply by email"
                    >
                      Reply to {row.reply_email}
                    </a>
                  ) : (
                    <Badge title="They left no email to reply to">No reply email</Badge>
                  )}
                  {row.platform && <Badge>{PLATFORM_LABELS[row.platform] ?? row.platform}</Badge>}
                  {row.app_version && <Badge>v{row.app_version}</Badge>}
                </div>
              </li>
            ))}
          </ul>
        )}

        <Pagination
          page={params.page}
          pageSize={data.pageSize}
          total={data.total}
          basePath="/support"
          params={urlParams}
        />
      </Card>
    </>
  );
}
