'use client';

import { useQuery } from '@tanstack/react-query';
import { Mail, TriangleAlert } from 'lucide-react';
import type { ReactNode } from 'react';

import { Avatar } from '@/components/admin/avatar';
import { Time, UserCell } from '@/components/admin/display';
import { EmptyState } from '@/components/admin/empty-state';
import { FilterBar, RangeTabs, SearchInput } from '@/components/admin/filters';
import { CardFooterPager } from '@/components/admin/list-rows';
import { PageBody, PageHeader } from '@/components/admin/page-header';
import { QueryError } from '@/components/admin/query-error';
import { RefreshControls } from '@/components/admin/refresh-controls';
import { DataTablePagination } from '@/components/data-table/pagination';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useListParams } from '@/hooks/use-list-params';
import { useLiveRefresh } from '@/hooks/use-live-refresh';
import { formatNumber } from '@/lib/format';
import { parseSupportParams, type SupportSource } from '@/lib/params';
import type { SupportMessages, WebSupportMessages } from '@/lib/queries';
import { isAppleRelay, replyTarget, webCategoryLabel } from '@/lib/support';
import { supportQuery } from '@/queries/support';

const KEYS = ['source', 'q', 'page'] as const;
const REFRESH_SECONDS = 60;
const PLATFORM_LABELS: Record<string, string> = { ios: 'iOS', android: 'Android' };

type WebOk = Extract<WebSupportMessages, { status: 'ok' }>;

function weekSubtitle(n: number, where: string): string {
  return `${formatNumber(n)} ${n === 1 ? 'message' : 'messages'} in the last 7 days · ${where}`;
}

function Notice({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Alert>
      <TriangleAlert />
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription>{children}</AlertDescription>
    </Alert>
  );
}

function ReplyButton({ email, subject }: { email: string; subject: string }) {
  return (
    <Button asChild size="sm" variant="outline" className="h-7">
      <a href={`mailto:${email}?subject=${encodeURIComponent(subject)}`} title="Reply by email">
        <Mail />
        Reply to {email}
      </a>
    </Button>
  );
}

export function SupportView() {
  const { params, update } = useListParams(KEYS, parseSupportParams);
  const query = useQuery(supportQuery(params));
  const live = useLiveRefresh(['support'], REFRESH_SECONDS);
  const data = query.data;

  const lastWeek =
    data?.source === 'app'
      ? data.app?.lastWeek
      : data?.source === 'web' && data.web.status === 'ok'
        ? data.web.lastWeek
        : undefined;

  return (
    <PageBody>
      <PageHeader
        title="Support"
        description={
          lastWeek === undefined
            ? 'Both support inboxes, newest first. Read-only: reply by email.'
            : weekSubtitle(
                lastWeek,
                params.source === 'web'
                  ? 'from the support page on the website'
                  : 'from Settings → Support & Connect in the app',
              )
        }
        actions={
          <RefreshControls
            enabled={live.enabled}
            setEnabled={live.setEnabled}
            seconds={REFRESH_SECONDS}
          />
        }
      />
      <FilterBar>
        <RangeTabs<SupportSource>
          label="Support inbox"
          value={params.source}
          options={[
            { value: 'app', label: 'App' },
            { value: 'web', label: 'Website' },
          ]}
          onChange={(source) => update({ source: source === 'app' ? null : source })}
        />
        <SearchInput
          value={params.q}
          onChange={(q) => update({ q })}
          placeholder={
            params.source === 'web' ? 'Message text, name or email' : 'Message text or email'
          }
        />
      </FilterBar>

      {data ? (
        data.source === 'app' ? (
          data.app ? (
            <AppInbox data={data.app} page={params.page} searching={Boolean(params.q)} />
          ) : (
            <Notice title="The support_messages table doesn’t exist on this database yet.">
              <p>Deploy the backend so its migration runs, then reload.</p>
            </Notice>
          )
        ) : data.web.status === 'unconfigured' ? (
          <Notice title="The website’s database isn’t connected.">
            <p>
              Set <code>WEB_DATABASE_URL</code> in the admin environment to the website Supabase
              project’s connection string (Supabase → Connect → Session pooler, port 5432), then
              restart the admin. Use a read-only role if you can — see the admin README.
            </p>
          </Notice>
        ) : data.web.status === 'missing-table' ? (
          <Notice title="The website’s support_messages table doesn’t exist yet.">
            <p>
              Run <code>supabase/migrations/20261125000000_create_support_messages.sql</code> from
              the website repo in that project’s SQL Editor, then reload.
            </p>
          </Notice>
        ) : (
          <WebInbox data={data.web} page={params.page} searching={Boolean(params.q)} />
        )
      ) : query.isError ? (
        <QueryError error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        <Card className="gap-2 p-4">
          {Array.from({ length: 5 }, (_, i) => (
            <Skeleton key={i} className="h-24" />
          ))}
        </Card>
      )}
    </PageBody>
  );
}

function Inbox({
  total,
  rows,
  page,
  pageSize,
  empty,
  children,
}: {
  total: number;
  rows: number;
  page: number;
  pageSize: number;
  empty: { title: string; body: string };
  children: ReactNode;
}) {
  return (
    <Card className="gap-0 py-0">
      {rows === 0 ? (
        <div className="p-6">
          <EmptyState title={total > 0 ? 'This page is past the end' : empty.title}>
            {total > 0 ? null : empty.body}
          </EmptyState>
        </div>
      ) : (
        <ul className="divide-y">{children}</ul>
      )}
      <CardFooterPager>
        <DataTablePagination page={page} pageSize={pageSize} total={total} />
      </CardFooterPager>
    </Card>
  );
}

function Message({
  who,
  at,
  message,
  badges,
}: {
  who: ReactNode;
  at: ReactNode;
  message: string;
  badges: ReactNode;
}) {
  return (
    <li className="grid gap-2.5 px-6 py-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {who}
        <span className="text-xs text-muted-foreground">{at}</span>
      </div>
      <p className="max-w-prose text-sm leading-relaxed whitespace-pre-wrap">{message}</p>
      <div className="flex flex-wrap items-center gap-1.5">{badges}</div>
    </li>
  );
}

function AppInbox({
  data,
  page,
  searching,
}: {
  data: SupportMessages;
  page: number;
  searching: boolean;
}) {
  const now = Date.parse(data.generatedAt);
  return (
    <Inbox
      total={data.total}
      rows={data.rows.length}
      page={page}
      pageSize={data.pageSize}
      empty={
        searching
          ? { title: 'No messages match that search', body: 'Try a different word or email.' }
          : {
              title: 'No messages yet',
              body: 'Messages sent from Settings → Support & Connect in the app appear here.',
            }
      }
    >
      {data.rows.map((row) => {
        const reply = replyTarget(row);
        return (
          <Message
            key={row.id}
            who={
              <UserCell
                id={row.user_id}
                name={row.name}
                email={row.account_email}
                anonymous={row.is_anonymous}
              />
            }
            at={<Time iso={row.created_at} timeZone={data.timeZone} now={now} />}
            message={row.message}
            badges={
              <>
                {reply ? (
                  <ReplyButton email={reply.email} subject="Re: your message to Aura" />
                ) : (
                  <Badge variant="outline" title="Anonymous account, and they typed no email">
                    No reply email
                  </Badge>
                )}
                {reply?.source === 'typed' ? (
                  <Badge variant="outline" title="They typed this email in the form">
                    Typed in form
                  </Badge>
                ) : null}
                {reply?.source === 'account' ? (
                  <Badge
                    variant="outline"
                    title="They left the email field blank, so this is the email they signed in with"
                  >
                    Sign-in email
                  </Badge>
                ) : null}
                {isAppleRelay(reply?.email) ? (
                  <Badge
                    variant="secondary"
                    title="Apple “Hide My Email” address. Apple delivers your reply only if the address you send from is registered in the Apple Developer account under Sign in with Apple for Email Communication."
                  >
                    Hidden Apple email
                  </Badge>
                ) : null}
                {row.platform ? (
                  <Badge variant="outline">{PLATFORM_LABELS[row.platform] ?? row.platform}</Badge>
                ) : null}
                {row.app_version ? <Badge variant="outline">v{row.app_version}</Badge> : null}
              </>
            }
          />
        );
      })}
    </Inbox>
  );
}

function WebInbox({ data, page, searching }: { data: WebOk; page: number; searching: boolean }) {
  const now = Date.parse(data.generatedAt);
  return (
    <Inbox
      total={data.total}
      rows={data.rows.length}
      page={page}
      pageSize={data.pageSize}
      empty={
        searching
          ? {
              title: 'No messages match that search',
              body: 'Try a different word, name or email.',
            }
          : {
              title: 'No messages yet',
              body: 'Messages sent from the website’s support page appear here.',
            }
      }
    >
      {data.rows.map((row) => (
        <Message
          key={row.id}
          who={
            // Not a link: a website visitor isn't an app account.
            <span className="flex min-w-0 items-center gap-2">
              <Avatar name={row.name} email={row.email} />
              <span className="grid min-w-0 leading-tight">
                <span className="truncate font-medium">
                  {row.name?.trim() || <span className="text-muted-foreground">No name</span>}
                </span>
                <span className="truncate text-xs text-muted-foreground">{row.email}</span>
              </span>
            </span>
          }
          at={<Time iso={row.created_at} timeZone={data.timeZone} now={now} />}
          message={row.message}
          badges={
            <>
              <ReplyButton
                email={row.email}
                subject={`Re: ${webCategoryLabel(row.category)} — your message to Aura`}
              />
              <Badge variant="secondary" title="Topic chosen on the website form">
                {webCategoryLabel(row.category)}
              </Badge>
              <Badge variant="outline" title="Sent from the website">
                Website
              </Badge>
              {row.source ? (
                <Badge variant="outline" title="Page the form was sent from">
                  {row.source}
                </Badge>
              ) : null}
              {row.country ? (
                <Badge variant="outline" title="Visitor’s country">
                  {row.country}
                </Badge>
              ) : null}
            </>
          }
        />
      ))}
    </Inbox>
  );
}
