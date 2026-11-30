'use client';

import { useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';

import { EmptyState } from '@/components/admin/empty-state';
import { RangeTabs } from '@/components/admin/filters';
import { PageBody, PageHeader } from '@/components/admin/page-header';
import { QueryError } from '@/components/admin/query-error';
import { SectionCard } from '@/components/admin/section-card';
import { StatCard } from '@/components/admin/stat-card';
import { DataTable } from '@/components/data-table/data-table';
import { Skeleton } from '@/components/ui/skeleton';
import { unlessDefault, useListParams } from '@/hooks/use-list-params';
import { formatNumber, formatPercent } from '@/lib/format';
import {
  cohortReady,
  FUNNEL_RANGE_LABELS,
  FUNNEL_RANGES,
  funnelRows,
  parseFunnelParams,
  RETENTION_DAYS,
  type FunnelStep,
} from '@/lib/funnel';
import { screenInfo } from '@/lib/onboarding';
import type { FunnelResult, RetentionCohort } from '@/lib/queries';
import { funnelQuery } from '@/queries/funnel';

const KEYS = ['range'] as const;
const num = { className: 'text-right tabular-nums' };

type Row = ReturnType<typeof funnelRows>[number];

function pct(value: number | null): string {
  return value === null ? '—' : `${Math.round(value * 100)}%`;
}

function weekLabel(day: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
  }).format(new Date(`${day}T12:00:00Z`));
}

export function FunnelView() {
  const { params, update } = useListParams(KEYS, parseFunnelParams);
  const query = useQuery(funnelQuery(params));

  return (
    <PageBody>
      <PageHeader
        title="Funnel & retention"
        description="Where new people stop in onboarding, and how many come back. Signed-in accounts only; sandbox and internal test accounts are left out. Ritual completion and streaks are kept on the phone only, so they can't be shown here."
      />
      <RangeTabs
        label="Who"
        value={params.range}
        options={FUNNEL_RANGES.map((range) => ({
          value: range,
          label: FUNNEL_RANGE_LABELS[range],
        }))}
        onChange={(range) => update({ range: unlessDefault(range, '90d') })}
      />
      {query.data ? (
        <Funnel data={query.data} rangeLabel={FUNNEL_RANGE_LABELS[params.range]} />
      ) : query.isError ? (
        <QueryError error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        <div className="grid gap-4">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            {Array.from({ length: 5 }, (_, i) => (
              <Skeleton key={i} className="h-28" />
            ))}
          </div>
          <Skeleton className="h-96" />
        </div>
      )}
    </PageBody>
  );
}

function Funnel({ data, rangeLabel }: { data: FunnelResult; rangeLabel: string }) {
  const now = Date.parse(data.generatedAt);
  const steps: FunnelStep[] = [
    { key: 'signed_up', label: 'Signed up', users: data.signedUp },
    { key: 'started', label: 'Answered a first question', users: data.startedOnboarding },
    ...data.screens.map((screen) => {
      const info = screenInfo(screen.screen_id);
      return {
        key: `screen:${screen.screen_id}`,
        label: `${info.step} · ${info.question}`,
        users: screen.users,
      };
    }),
    { key: 'finished', label: 'Finished onboarding', users: data.finishedOnboarding },
    { key: 'letter_ready', label: 'Letter ready', users: data.letterReady },
    { key: 'letter_kept', label: 'Heard the Letter to the end', users: data.letterKept },
    { key: 'subscribed', label: 'Started a trial or paid', users: data.subscribed },
  ];
  const rows = funnelRows(steps);
  const biggestDrop = rows
    .slice(1)
    .reduce<Row | null>((worst, row) => (row.dropped > (worst?.dropped ?? 0) ? row : worst), null);

  const funnelColumns: ColumnDef<Row>[] = [
    {
      id: 'step',
      header: 'Step',
      cell: ({ row }) => (
        <span className="grid min-w-56 gap-1 whitespace-normal">
          {row.original.label}
          <span
            className="h-1.5 rounded-full bg-chart-1/70"
            style={{ width: `${Math.round((row.original.ofStart ?? 0) * 100)}%` }}
            aria-hidden
          />
        </span>
      ),
    },
    {
      id: 'people',
      header: 'People',
      cell: ({ row }) => formatNumber(row.original.users),
      meta: num,
    },
    { id: 'start', header: 'Of sign-ups', cell: ({ row }) => pct(row.original.ofStart), meta: num },
    {
      id: 'prev',
      header: 'Of step before',
      cell: ({ row }) => pct(row.original.ofPrevious),
      meta: num,
    },
    {
      id: 'lost',
      header: 'Lost',
      cell: ({ row }) => (row.original.dropped > 0 ? formatNumber(row.original.dropped) : '—'),
      meta: num,
    },
  ];

  const cohortColumns: ColumnDef<RetentionCohort>[] = [
    {
      id: 'week',
      header: 'Week of',
      cell: ({ row }) => `${weekLabel(row.original.week)} – ${weekLabel(row.original.week_end)}`,
      meta: { className: 'whitespace-nowrap' },
    },
    {
      id: 'size',
      header: 'Signed up',
      cell: ({ row }) => formatNumber(row.original.size),
      meta: num,
    },
    ...RETENTION_DAYS.map((day): ColumnDef<RetentionCohort> => ({
      id: `d${day}`,
      header: `Day ${day}`,
      cell: ({ row: { original: cohort } }) => {
        if (!cohortReady(cohort.week_end, day, now))
          return <span className="text-muted-foreground">not yet</span>;
        const count = day === 1 ? cohort.d1 : day === 7 ? cohort.d7 : cohort.d30;
        const share = cohort.size > 0 ? count / cohort.size : 0;
        return (
          <span
            title={`${formatNumber(count)} of ${formatNumber(cohort.size)}`}
            className="inline-block min-w-12 rounded px-1.5 py-0.5"
            style={{
              backgroundColor: `color-mix(in oklch, var(--chart-2) ${Math.round(share * 60)}%, transparent)`,
            }}
          >
            {formatPercent(count, cohort.size)}
          </span>
        );
      },
      meta: num,
    })),
  ];

  return (
    <>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        <StatCard label="Signed up" value={formatNumber(data.signedUp)} />
        <StatCard
          label="Finished onboarding"
          value={formatPercent(data.finishedOnboarding, data.signedUp)}
          hint={`${formatNumber(data.finishedOnboarding)} people`}
        />
        <StatCard
          label="Heard the Letter"
          value={formatPercent(data.letterKept, data.signedUp)}
          hint={`${formatNumber(data.letterKept)} people`}
        />
        <StatCard
          label="Trial or paid"
          value={formatPercent(data.subscribed, data.signedUp)}
          hint={`${formatNumber(data.subscribed)} people`}
        />
        <StatCard
          label="Biggest drop"
          value={biggestDrop ? formatNumber(biggestDrop.dropped) : '—'}
          hint={biggestDrop ? `lost before “${biggestDrop.label}”` : 'No drop-off yet'}
        />
      </div>

      <SectionCard
        title="Onboarding funnel"
        description={`${rangeLabel} · each step counts people who reached it at least once, in flow order`}
        flush
      >
        {data.signedUp === 0 ? (
          <div className="px-6 pb-6">
            <EmptyState title="No sign-ups in this range" />
          </div>
        ) : (
          <DataTable
            plain
            columns={funnelColumns}
            data={rows}
            getRowId={(row) => row.key}
            caption="Onboarding funnel"
          />
        )}
      </SectionCard>

      <SectionCard
        title="Retention by sign-up week"
        description="Share of each week's sign-ups who did something in the app on day 1, 7 and 30 after signing up (UTC weeks, last 12). “Not yet” until every person in the week has reached that day."
        flush
      >
        {data.cohorts.length === 0 ? (
          <div className="px-6 pb-6">
            <EmptyState title="No recent sign-ups" />
          </div>
        ) : (
          <DataTable
            plain
            columns={cohortColumns}
            data={data.cohorts}
            getRowId={(c) => c.week}
            caption="Retention by sign-up week"
          />
        )}
      </SectionCard>
    </>
  );
}
