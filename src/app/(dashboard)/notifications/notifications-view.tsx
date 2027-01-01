'use client';

import { useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';

import { ColumnChart } from '@/components/admin/charts';
import { KeyValues, Time, UserCell } from '@/components/admin/display';
import { EmptyState } from '@/components/admin/empty-state';
import { FilterBar, FilterSelect, RangeTabs } from '@/components/admin/filters';
import { CardFooterPager } from '@/components/admin/list-rows';
import { SendMessageButton } from '@/components/admin/message-dialog';
import { PageBody, PageHeader } from '@/components/admin/page-header';
import { QueryError } from '@/components/admin/query-error';
import { SectionCard } from '@/components/admin/section-card';
import { StatCard } from '@/components/admin/stat-card';
import { DataTable } from '@/components/data-table/data-table';
import { DataTablePagination } from '@/components/data-table/pagination';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { unlessDefault, useListParams } from '@/hooks/use-list-params';
import { formatNumber, formatPercent } from '@/lib/format';
import {
  lastDays,
  NOTIF_KIND_LABELS,
  NOTIF_RANGE_LABELS,
  NOTIF_RANGES,
  notifKindLabel,
  parseNotificationParams,
  type NotificationParams,
} from '@/lib/notifications';
import type { NotificationsResult } from '@/lib/queries';
import { notificationsQuery } from '@/queries/notifications';

import { MessagesCard } from './messages-card';

const KEYS = ['range', 'kind', 'page'] as const;
const num = { className: 'text-right tabular-nums' };

type KindRow = NotificationsResult['byKind'][number];
type SendRow = NotificationsResult['rows'][number];

function dayLabel(day: string, style: 'short' | 'long'): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC',
    ...(style === 'long' ? { weekday: 'short' } : {}),
    day: 'numeric',
    month: 'short',
  }).format(new Date(`${day}T12:00:00Z`));
}

export function NotificationsView() {
  const { params, update } = useListParams(KEYS, parseNotificationParams);
  const query = useQuery(notificationsQuery(params));

  return (
    <PageBody>
      <PageHeader
        title="Notifications"
        description="Pushes we sent and how many were opened. Delivery receipts aren't stored, so a push that never arrived looks the same as one that wasn't opened. Recent sends read low until people have had time to open them."
        actions={<SendMessageButton label="Send to all users" audience={{ kind: 'all' }} />}
      />
      <MessagesCard />
      <RangeTabs
        label="Range"
        value={params.range}
        options={NOTIF_RANGES.map((range) => ({ value: range, label: NOTIF_RANGE_LABELS[range] }))}
        onChange={(range) => update({ range: unlessDefault(range, '7d') })}
      />
      {query.data ? (
        <Notifications
          data={query.data}
          params={params}
          dimmed={query.isPlaceholderData}
          setKind={(kind) => update({ kind: unlessDefault(kind, 'all') })}
        />
      ) : query.isError ? (
        <QueryError error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        <Skeleton className="h-96" />
      )}
    </PageBody>
  );
}

function Notifications({
  data,
  params,
  dimmed,
  setKind,
}: {
  data: NotificationsResult;
  params: NotificationParams;
  dimmed: boolean;
  setKind: (kind: string) => void;
}) {
  const { totals, health, timeZone } = data;
  const now = Date.parse(data.generatedAt);
  const byDay = new Map(data.daily.map((d) => [d.day, d]));
  const days = lastDays(30);
  const unreachable = Math.max(0, health.accounts - health.reachable);
  const rangeLabel = NOTIF_RANGE_LABELS[params.range];

  const kindColumns: ColumnDef<KindRow>[] = [
    {
      id: 'kind',
      header: 'Kind',
      cell: ({ row }) => (
        <button
          type="button"
          className="text-left hover:underline"
          onClick={() => setKind(row.original.kind)}
        >
          {notifKindLabel(row.original.kind)}
        </button>
      ),
    },
    { id: 'sent', header: 'Sent', cell: ({ row }) => formatNumber(row.original.sent), meta: num },
    {
      id: 'opened',
      header: 'Opened',
      cell: ({ row }) => (
        <>
          {formatNumber(row.original.opened)}{' '}
          <span className="text-xs text-muted-foreground">
            {formatPercent(row.original.opened, row.original.sent)}
          </span>
        </>
      ),
      meta: num,
    },
    {
      id: 'users',
      header: 'People',
      cell: ({ row }) => formatNumber(row.original.users),
      meta: num,
    },
    {
      id: 'last',
      header: 'Last sent',
      cell: ({ row }) => (
        <span className="text-muted-foreground">
          <Time iso={row.original.last_sent_at} timeZone={timeZone} now={now} />
        </span>
      ),
      meta: { className: 'whitespace-nowrap' },
    },
  ];

  const sendColumns: ColumnDef<SendRow>[] = [
    {
      id: 'sent',
      header: 'Sent',
      cell: ({ row }) => (
        <span className="text-muted-foreground">
          <Time iso={row.original.sent_at} timeZone={timeZone} now={now} />
        </span>
      ),
      meta: { className: 'whitespace-nowrap' },
    },
    {
      id: 'user',
      header: 'User',
      cell: ({ row: { original: r } }) =>
        r.email || r.name ? (
          <UserCell id={r.user_id} name={r.name} email={r.email} />
        ) : (
          <span className="font-mono text-xs text-muted-foreground">{r.user_id.slice(0, 8)}</span>
        ),
      meta: { className: 'min-w-48' },
    },
    { id: 'kind', header: 'Kind', cell: ({ row }) => notifKindLabel(row.original.kind) },
    {
      id: 'opened',
      header: 'Opened',
      cell: ({ row }) =>
        row.original.opened_at ? (
          <Badge variant="secondary">
            opened <Time iso={row.original.opened_at} timeZone={timeZone} now={now} />
          </Badge>
        ) : (
          <span className="text-muted-foreground">not opened</span>
        ),
      meta: { className: 'whitespace-nowrap' },
    },
  ];

  // Every kind sent in the range, plus the selected one even if it has none.
  const kinds = [
    ...new Set([
      ...data.byKind.map((k) => k.kind),
      ...(params.kind === 'all' ? [] : [params.kind]),
    ]),
  ];

  return (
    <>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <StatCard
          label="Sent"
          value={formatNumber(totals.sent)}
          hint={`to ${formatNumber(totals.users)} people · ${rangeLabel}`}
        />
        <StatCard
          label="Opened"
          value={formatPercent(totals.opened, totals.sent)}
          hint={`${formatNumber(totals.opened)} of ${formatNumber(totals.sent)}`}
        />
        <StatCard
          label="Can receive push"
          value={formatNumber(health.reachable)}
          hint={`of ${formatNumber(health.accounts)} signed-in accounts`}
        />
        <StatCard
          label="No working push token"
          value={formatNumber(unreachable)}
          hint="Never allowed push, or the app is gone from every device"
        />
      </div>

      <SectionCard title="Sent per day" description="Last 30 days (UTC) · the line is opens">
        <ColumnChart
          caption="Notifications sent and opened per day, last 30 days"
          valueLabel="Sent"
          secondaryLabel="Opened"
          data={days.map((day, i) => {
            const d = byDay.get(day);
            return {
              key: day,
              label: i % 5 === 0 || i === days.length - 1 ? dayLabel(day, 'short') : '',
              title: `${dayLabel(day, 'long')} · ${formatNumber(d?.sent ?? 0)} sent, ${formatNumber(d?.opened ?? 0)} opened`,
              value: d?.sent ?? 0,
              secondary: d?.opened ?? 0,
              highlight: i === days.length - 1,
            };
          })}
        />
      </SectionCard>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <SectionCard title="By kind" description={rangeLabel} flush>
          {data.byKind.length === 0 ? (
            <div className="px-6 pb-6">
              <EmptyState title="Nothing sent in this range" />
            </div>
          ) : (
            <DataTable
              plain
              columns={kindColumns}
              data={data.byKind}
              getRowId={(r) => r.kind}
              caption="Notifications by kind"
            />
          )}
        </SectionCard>
        <SectionCard title="Push tokens" description="Who we can reach right now (all time)">
          <KeyValues
            items={[
              { label: 'Active tokens', value: formatNumber(health.active_tokens) },
              {
                label: 'Retired tokens',
                value: `${formatNumber(health.retired_tokens)} (Expo said the app is gone from that device)`,
              },
              {
                label: 'Accounts with 2+ active tokens',
                value: `${formatNumber(health.multi_device)} (several devices, or a stale one still active, #56)`,
              },
              { label: 'Daily arrival turned off', value: formatNumber(health.arrival_off) },
            ]}
          />
        </SectionCard>
      </div>

      <SectionCard
        title={params.kind === 'all' ? 'Recent sends' : notifKindLabel(params.kind)}
        description={`${rangeLabel} · newest first`}
        action={
          <FilterBar>
            <FilterSelect
              label="Kind"
              value={params.kind}
              options={[
                { value: 'all', label: 'Every kind' },
                ...kinds.map((kind) => ({
                  value: kind,
                  label: NOTIF_KIND_LABELS[kind] ?? notifKindLabel(kind),
                })),
              ]}
              onChange={setKind}
            />
          </FilterBar>
        }
        flush
      >
        {data.total === 0 ? (
          <div className="px-6 pb-6">
            <EmptyState title="Nothing sent" />
          </div>
        ) : (
          <>
            <DataTable
              plain
              columns={sendColumns}
              data={data.rows}
              getRowId={(r) => r.id}
              caption="Recent sends"
              className={dimmed ? 'opacity-60 transition-opacity' : ''}
            />
            <CardFooterPager>
              <DataTablePagination page={params.page} pageSize={data.pageSize} total={data.total} />
            </CardFooterPager>
          </>
        )}
      </SectionCard>
    </>
  );
}
