import type { Metadata } from 'next';
import Link from 'next/link';

import { AutoRefresh, AutoSubmitForm } from '@/components/client';
import { Pagination } from '@/components/pagination';
import { Avatar, Badge, Card, EmptyState, PageHeader, Time, UserCell } from '@/components/ui';
import { requireAdmin } from '@/lib/auth';
import { formatNumber } from '@/lib/format';
import {
  parseSupportParams,
  withParams,
  type RawSearchParams,
  type SupportParams,
  type SupportSource,
} from '@/lib/params';
import { getSupportMessages, getWebSupportMessages } from '@/lib/queries';
import { isAppleRelay, replyTarget, webCategoryLabel } from '@/lib/support';

export const metadata: Metadata = { title: 'Support' };

const PLATFORM_LABELS: Record<string, string> = { ios: 'iOS', android: 'Android' };

/**
 * Both support inboxes, newest first. Read-only: reply by email.
 *
 * - **App** — Settings → Support & Connect in the app (the app's database).
 * - **Website** — the /support form on the website (the website's own Supabase
 *   project, read over WEB_DATABASE_URL).
 */
export default async function SupportPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  await requireAdmin();
  const params = parseSupportParams(await searchParams);

  return params.source === 'web' ? <WebInbox params={params} /> : <AppInbox params={params} />;
}

function SourceTabs({ active }: { active: SupportSource }) {
  const tabs = [
    { key: 'app', href: '/support', label: 'App' },
    { key: 'web', href: '/support?source=web', label: 'Website' },
  ] as const;
  return (
    <nav className="tabs" aria-label="Support inbox">
      {tabs.map((tab) => (
        <Link
          key={tab.key}
          href={tab.href}
          className={tab.key === active ? 'tab tab-active' : 'tab'}
          aria-current={tab.key === active ? 'page' : undefined}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}

function SearchBar({ params, placeholder }: { params: SupportParams; placeholder: string }) {
  const reset = params.source === 'web' ? '/support?source=web' : '/support';
  return (
    <AutoSubmitForm action="/support" className="filters">
      {params.source === 'web' && <input type="hidden" name="source" value="web" />}
      <label className="field field-grow">
        <span className="field-label">Search</span>
        <input
          className="input"
          type="search"
          name="q"
          defaultValue={params.q}
          placeholder={placeholder}
          autoComplete="off"
        />
      </label>
      <div className="filters-actions">
        <button type="submit" className="button button-primary">
          Search
        </button>
        {params.q && (
          <Link href={reset} className="button button-ghost">
            Reset
          </Link>
        )}
      </div>
    </AutoSubmitForm>
  );
}

function weekSubtitle(n: number, where: string): string {
  return `${formatNumber(n)} ${n === 1 ? 'message' : 'messages'} in the last 7 days · ${where}`;
}

// ---------------------------------------------------------------------------
// App inbox (unchanged behaviour)
// ---------------------------------------------------------------------------

async function AppInbox({ params }: { params: SupportParams }) {
  const data = await getSupportMessages(params);

  if (!data) {
    return (
      <>
        <PageHeader title="Support" />
        <SourceTabs active="app" />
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
        subtitle={weekSubtitle(data.lastWeek, 'from Settings → Support & Connect in the app')}
        actions={<AutoRefresh seconds={60} />}
      />
      <SourceTabs active="app" />

      <Card flush>
        <SearchBar params={params} placeholder="Message text or email" />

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
            {data.rows.map((row) => {
              const reply = replyTarget(row);
              return (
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
                    {reply ? (
                      <a
                        className="badge badge-ember"
                        href={`mailto:${reply.email}?subject=${encodeURIComponent(
                          'Re: your message to Aura',
                        )}`}
                        title="Reply by email"
                      >
                        Reply to {reply.email}
                      </a>
                    ) : (
                      <Badge title="Anonymous account, and they typed no email">
                        No reply email
                      </Badge>
                    )}
                    {reply?.source === 'typed' && (
                      <Badge title="They typed this email in the form">Typed in form</Badge>
                    )}
                    {reply?.source === 'account' && (
                      <Badge title="They left the email field blank, so this is the email they signed in with">
                        Sign-in email
                      </Badge>
                    )}
                    {isAppleRelay(reply?.email) && (
                      <Badge
                        tone="olive"
                        title="Apple “Hide My Email” address. Apple delivers your reply only if the address you send from is registered in the Apple Developer account under Sign in with Apple for Email Communication."
                      >
                        Hidden Apple email
                      </Badge>
                    )}
                    {row.platform && <Badge>{PLATFORM_LABELS[row.platform] ?? row.platform}</Badge>}
                    {row.app_version && <Badge>v{row.app_version}</Badge>}
                  </div>
                </li>
              );
            })}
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

// ---------------------------------------------------------------------------
// Website inbox
// ---------------------------------------------------------------------------

async function WebInbox({ params }: { params: SupportParams }) {
  const data = await getWebSupportMessages(params);

  if (data.status === 'unconfigured') {
    return (
      <>
        <PageHeader title="Support" />
        <SourceTabs active="web" />
        <div className="notice notice-warn" role="alert">
          <strong>The website’s database isn’t connected.</strong>
          <p>
            Set <code>WEB_DATABASE_URL</code> in the admin environment to the website Supabase
            project’s connection string (Supabase → Connect → Session pooler, port 5432), then
            restart the admin. Use a read-only role if you can — see the admin README.
          </p>
        </div>
      </>
    );
  }

  if (data.status === 'missing-table') {
    return (
      <>
        <PageHeader title="Support" />
        <SourceTabs active="web" />
        <div className="notice notice-warn" role="alert">
          <strong>The website’s support_messages table doesn’t exist yet.</strong>
          <p>
            Run <code>supabase/migrations/20261125000000_create_support_messages.sql</code> from the
            website repo in that project’s SQL Editor, then reload.
          </p>
        </div>
      </>
    );
  }

  const now = Date.parse(data.generatedAt);
  const urlParams = { source: 'web', q: params.q || undefined };

  return (
    <>
      <PageHeader
        title="Support"
        subtitle={weekSubtitle(data.lastWeek, 'from the support page on the website')}
        actions={<AutoRefresh seconds={60} />}
      />
      <SourceTabs active="web" />

      <Card flush>
        <SearchBar params={params} placeholder="Message text, name or email" />

        {data.rows.length === 0 && data.total > 0 ? (
          <EmptyState title="This page is past the end">
            <Link href={`/support${withParams(urlParams, {})}`} className="link">
              Back to the first page
            </Link>
          </EmptyState>
        ) : data.rows.length === 0 ? (
          <EmptyState title={params.q ? 'No messages match that search' : 'No messages yet'}>
            {params.q
              ? 'Try a different word, name or email.'
              : 'Messages sent from the website’s support page appear here.'}
          </EmptyState>
        ) : (
          <ul className="list">
            {data.rows.map((row) => (
              <li key={row.id} className="list-row support-row">
                <div className="support-head">
                  {/* Not a link: a website visitor isn't an app account. */}
                  <span className="user-cell">
                    <Avatar name={row.name} email={row.email} size="sm" />
                    <span className="user-cell-text">
                      <span className="user-name">
                        {row.name?.trim() || <span className="muted">No name</span>}
                      </span>
                      <span className="user-email">{row.email}</span>
                    </span>
                  </span>
                  <span className="support-meta muted">
                    <Time iso={row.created_at} timeZone={data.timeZone} now={now} />
                  </span>
                </div>
                <p className="support-message">{row.message}</p>
                <div className="badges">
                  <a
                    className="badge badge-ember"
                    href={`mailto:${row.email}?subject=${encodeURIComponent(
                      `Re: ${webCategoryLabel(row.category)} — your message to Aura`,
                    )}`}
                    title="Reply by email"
                  >
                    Reply to {row.email}
                  </a>
                  <Badge tone="olive" title="Topic chosen on the website form">
                    {webCategoryLabel(row.category)}
                  </Badge>
                  <Badge title="Sent from the website">Website</Badge>
                  {row.source && <Badge title="Page the form was sent from">{row.source}</Badge>}
                  {row.country && <Badge title="Visitor’s country">{row.country}</Badge>}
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
