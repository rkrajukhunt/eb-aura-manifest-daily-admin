'use client';

import { useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { useState } from 'react';
import { toast } from 'sonner';

import { Time } from '@/components/admin/display';
import { EmptyState } from '@/components/admin/empty-state';
import { QueryError } from '@/components/admin/query-error';
import { SectionCard } from '@/components/admin/section-card';
import { DataTable } from '@/components/data-table/data-table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useSendMessage } from '@/hooks/use-send-message';
import { formatNumber } from '@/lib/format';
import { channelLabel, resultSentence } from '@/lib/messages';
import type { AdminMessageRow } from '@/lib/queries';
import { messagesQuery } from '@/queries/messages';

const num = { className: 'text-right tabular-nums' };

/** A popup on its own has no push results. */
const pushCount = (row: AdminMessageRow, count: number) => (row.push ? formatNumber(count) : '–');

/** Messages written here, with their results and Resume for one that stopped. */
export function MessagesCard() {
  const query = useQuery(messagesQuery);
  const { run, totals } = useSendMessage();
  const [resuming, setResuming] = useState<string | null>(null);

  const resume = async (row: AdminMessageRow) => {
    setResuming(row.id);
    const outcome = await run(row.id, row.waiting);
    const description = resultSentence(outcome.totals);
    if (outcome.problem) toast.error(outcome.problem, { description });
    else toast.success('Done.', { description });
    setResuming(null);
  };

  const data = query.data;
  const now = data ? Date.parse(data.generatedAt) : 0;
  const columns: ColumnDef<AdminMessageRow>[] = [
    {
      id: 'message',
      header: 'Message',
      cell: ({ row: { original: m } }) => (
        <span className="grid max-w-md leading-tight whitespace-normal">
          <span className="font-medium">{m.title}</span>
          <span className="text-xs text-muted-foreground">{m.body}</span>
          {m.popupBody ? (
            <span className="mt-1 text-xs whitespace-pre-wrap text-muted-foreground">
              Popup: {m.popupBody}
            </span>
          ) : null}
        </span>
      ),
      meta: { className: 'min-w-64' },
    },
    {
      id: 'to',
      header: 'To',
      cell: ({ row: { original: m } }) =>
        m.audience === 'test' ? (
          <Badge variant="outline">Test</Badge>
        ) : (
          `${m.audience === 'all' ? 'Everyone' : 'Selected'} (${formatNumber(m.selected)})`
        ),
      meta: { className: 'whitespace-nowrap' },
    },
    {
      id: 'channel',
      header: 'As',
      cell: ({ row }) => channelLabel(row.original),
      meta: { className: 'whitespace-nowrap' },
    },
    {
      id: 'sent',
      header: 'Push sent',
      cell: ({ row: { original: m } }) => pushCount(m, m.sent),
      meta: num,
    },
    {
      id: 'unreachable',
      header: 'No push',
      cell: ({ row: { original: m } }) => pushCount(m, m.unreachable),
      meta: num,
    },
    {
      id: 'failed',
      header: 'Failed',
      cell: ({ row: { original: m } }) => pushCount(m, m.failed),
      meta: num,
    },
    {
      id: 'read',
      header: 'Read',
      cell: ({ row: { original: m } }) => (
        <span className="grid leading-tight">
          {formatNumber(m.read)}
          <span className="text-xs text-muted-foreground">
            {[
              ...(m.push ? [`${formatNumber(m.opened)} tapped`] : []),
              ...(m.popup ? [`${formatNumber(m.seen)} saw the popup`] : []),
            ].join(', ')}
          </span>
        </span>
      ),
      meta: num,
    },
    {
      id: 'by',
      header: 'By',
      cell: ({ row: { original: m } }) => (
        <span className="grid leading-tight">
          {m.actor}
          <span className="text-xs text-muted-foreground">
            <Time iso={m.createdAt} timeZone={data?.timeZone ?? 'UTC'} now={now} />
          </span>
        </span>
      ),
      meta: { className: 'whitespace-nowrap' },
    },
    {
      id: 'resume',
      header: '',
      cell: ({ row: { original: m } }) =>
        m.waiting > 0 ? (
          <Button
            size="sm"
            variant="outline"
            disabled={resuming !== null}
            onClick={() => void resume(m)}
          >
            {resuming === m.id
              ? `${formatNumber(totals?.remaining ?? m.waiting)} left…`
              : `Resume (${formatNumber(m.waiting)} waiting)`}
          </Button>
        ) : null,
    },
  ];

  return (
    <SectionCard
      title="Messages you sent"
      description="Newest 30. Push sent means the push service accepted it, not that the phone showed it. Read counts only app versions with popups."
      flush
    >
      {query.isPending ? (
        <Skeleton className="mx-6 mb-6 h-24" />
      ) : query.isError ? (
        <div className="px-6 pb-6">
          <QueryError error={query.error} onRetry={() => void query.refetch()} />
        </div>
      ) : !data || data.rows.length === 0 ? (
        <div className="px-6 pb-6">
          <EmptyState
            title={data ? 'No messages yet' : 'Waiting for the backend update that adds messages'}
          />
        </div>
      ) : (
        <DataTable
          plain
          columns={columns}
          data={data.rows}
          getRowId={(row) => row.id}
          caption="Messages sent from the admin panel"
        />
      )}
    </SectionCard>
  );
}
