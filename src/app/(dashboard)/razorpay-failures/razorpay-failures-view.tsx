'use client';

import { useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';

import { Time } from '@/components/admin/display';
import { EmptyState } from '@/components/admin/empty-state';
import { SubLine } from '@/components/admin/list-rows';
import { PageBody, PageHeader } from '@/components/admin/page-header';
import { QueryError } from '@/components/admin/query-error';
import { SectionCard } from '@/components/admin/section-card';
import { DataTable } from '@/components/data-table/data-table';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import type { RazorpayFailuresResult, RazorpayWebhookFailureRow } from '@/lib/queries';
import {
  webhookEntityIds,
  webhookFailureGivenUp,
  webhookFailureNeedsAttention,
  webhookFailureStateLabel,
} from '@/lib/razorpay';
import { razorpayFailuresQuery } from '@/queries/razorpay-failures';

export function RazorpayFailuresView() {
  const query = useQuery(razorpayFailuresQuery({}));
  return (
    <PageBody>
      <PageHeader
        title="Razorpay failures"
        description="Razorpay webhooks whose handler failed. The backend retries each with backoff for 72 hours, then gives up for manual follow-up. Red = given up, or still unresolved after an hour. Read-only."
      />
      {query.data ? (
        <Failures data={query.data} />
      ) : query.isError ? (
        <QueryError error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        <Skeleton className="h-96" />
      )}
    </PageBody>
  );
}

function Failures({ data }: { data: RazorpayFailuresResult }) {
  if (!data.available) {
    return (
      <EmptyState title="Razorpay retries aren't set up on this database yet">
        The page reads <code>razorpay_webhook_failures</code> (migration{' '}
        <code>20261221130000_razorpay_retries</code>). It appears after that backend deploy.
      </EmptyState>
    );
  }
  const now = Date.parse(data.generatedAt);
  const { timeZone } = data;

  const columns: ColumnDef<RazorpayWebhookFailureRow>[] = [
    {
      id: 'event',
      header: 'Event',
      cell: ({ row }) => <span className="font-mono text-xs">{row.original.event}</span>,
    },
    {
      id: 'ids',
      header: 'Razorpay ids',
      cell: ({ row }) => {
        const ids = webhookEntityIds(row.original.subject, row.original.body);
        return ids.length === 0 ? (
          <span className="text-muted-foreground">—</span>
        ) : (
          <span className="grid font-mono text-xs">
            {ids.map((id) => (
              <span key={id}>{id}</span>
            ))}
          </span>
        );
      },
    },
    {
      id: 'attempts',
      header: 'Attempts',
      cell: ({ row }) => row.original.attempts,
      meta: { className: 'text-right tabular-nums' },
    },
    {
      id: 'error',
      header: 'Last error',
      cell: ({ row }) =>
        row.original.last_error ? (
          <span className="line-clamp-3 max-w-md break-words text-xs">
            {row.original.last_error}
          </span>
        ) : (
          <span className="text-muted-foreground">—</span>
        ),
    },
    {
      id: 'state',
      header: 'State',
      cell: ({ row }) => {
        const r = row.original;
        return (
          <span className="grid gap-0.5">
            <Badge
              variant={
                webhookFailureGivenUp(r)
                  ? 'destructive'
                  : r.status === 'done'
                    ? 'secondary'
                    : 'outline'
              }
              className="w-fit"
            >
              {webhookFailureStateLabel(r)}
            </Badge>
            {r.status === 'pending' ? (
              <SubLine>
                next try <Time iso={r.next_attempt_at} timeZone={timeZone} now={now} />
              </SubLine>
            ) : r.status === 'done' ? (
              <SubLine>
                <Time iso={r.resolved_at} timeZone={timeZone} now={now} />
              </SubLine>
            ) : null}
          </span>
        );
      },
    },
    {
      id: 'created',
      header: 'Failed',
      cell: ({ row }) => <Time iso={row.original.created_at} timeZone={timeZone} now={now} />,
    },
  ];

  return (
    <SectionCard title="Failed webhooks" description="Newest first, last 200" flush>
      {data.rows.length === 0 ? (
        <div className="px-6 pb-6">
          <EmptyState title="No failed Razorpay webhooks." />
        </div>
      ) : (
        <DataTable
          plain
          columns={columns}
          data={data.rows}
          getRowId={(r) => r.id}
          caption="Failed Razorpay webhooks"
          rowClassName={(r) =>
            webhookFailureNeedsAttention(r, now)
              ? 'bg-destructive/10 text-destructive hover:bg-destructive/15'
              : undefined
          }
        />
      )}
    </SectionCard>
  );
}
