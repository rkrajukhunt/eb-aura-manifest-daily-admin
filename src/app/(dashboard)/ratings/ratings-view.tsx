'use client';

import { useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';

import { Time } from '@/components/admin/display';
import { EmptyState } from '@/components/admin/empty-state';
import { RangeTabs } from '@/components/admin/filters';
import { SubLine } from '@/components/admin/list-rows';
import { PageBody, PageHeader } from '@/components/admin/page-header';
import { QueryError } from '@/components/admin/query-error';
import { SectionCard } from '@/components/admin/section-card';
import { StatCard } from '@/components/admin/stat-card';
import { DataTable } from '@/components/data-table/data-table';
import { Skeleton } from '@/components/ui/skeleton';
import { unlessDefault, useListParams } from '@/hooks/use-list-params';
import { formatNumber, formatPercent } from '@/lib/format';
import type { RatingResult } from '@/lib/queries';
import {
  armLabel,
  parseRatingParams,
  platformLabel,
  RATING_RANGE_LABELS,
  RATING_RANGES,
} from '@/lib/ratings';
import { ratingsQuery } from '@/queries/ratings';

const KEYS = ['range'] as const;
const num = { className: 'text-right tabular-nums' };

type ArmRow = RatingResult['arms'][number];
type PlatformRow = RatingResult['platforms'][number];
type DayRow = RatingResult['days'][number];

const ARM_COLUMNS: ColumnDef<ArmRow>[] = [
  {
    id: 'arm',
    header: 'Arm',
    cell: ({ row }) => (
      <span className="grid">
        {armLabel(row.original.variant)}
        <SubLine className="font-mono">{row.original.variant}</SubLine>
      </span>
    ),
  },
  {
    id: 'counted',
    header: 'People counted',
    cell: ({ row }) => formatNumber(row.original.counted_people),
    meta: num,
  },
  {
    id: 'asked',
    header: 'People asked',
    cell: ({ row }) => (
      <>
        {formatNumber(row.original.prompted_people)}{' '}
        <span className="text-xs text-muted-foreground">
          {formatPercent(row.original.prompted_people, row.original.counted_people)}
        </span>
      </>
    ),
    meta: num,
  },
  {
    id: 'prompts',
    header: 'Sheets requested',
    cell: ({ row }) => formatNumber(row.original.prompts),
    meta: num,
  },
  {
    id: 'left',
    header: 'Asked after leaving early',
    cell: ({ row }) => (
      <>
        {formatNumber(row.original.prompts_after_leaving)}{' '}
        <span className="text-xs text-muted-foreground">
          {formatPercent(row.original.prompts_after_leaving, row.original.prompts)}
        </span>
      </>
    ),
    meta: num,
  },
  {
    id: 'at',
    header: 'Moment # at ask',
    cell: ({ row }) =>
      row.original.avg_moment_at_ask === null ? '—' : row.original.avg_moment_at_ask.toFixed(1),
    meta: num,
  },
  {
    id: 'moments',
    header: 'Moments counted',
    cell: ({ row }) => (
      <span className="grid">
        {formatNumber(row.original.counted_moments)}
        <SubLine>{formatNumber(row.original.counted_left)} left early</SubLine>
      </span>
    ),
    meta: num,
  },
  {
    id: 'store',
    header: '"Rate Aura" taps',
    cell: ({ row }) => formatNumber(row.original.store_opened),
    meta: num,
  },
];

const PLATFORM_COLUMNS: ColumnDef<PlatformRow>[] = [
  { id: 'arm', header: 'Arm', cell: ({ row }) => armLabel(row.original.variant) },
  { id: 'platform', header: 'Platform', cell: ({ row }) => platformLabel(row.original.platform) },
  {
    id: 'counted',
    header: 'People counted',
    cell: ({ row }) => formatNumber(row.original.counted_people),
    meta: num,
  },
  {
    id: 'prompts',
    header: 'Sheets requested',
    cell: ({ row }) => formatNumber(row.original.prompts),
    meta: num,
  },
];

const DAY_COLUMNS: ColumnDef<DayRow>[] = [
  { id: 'day', header: 'Day', cell: ({ row }) => row.original.day },
  { id: 'arm', header: 'Arm', cell: ({ row }) => armLabel(row.original.variant) },
  {
    id: 'moments',
    header: 'Moments counted',
    cell: ({ row }) => formatNumber(row.original.counted_moments),
    meta: num,
  },
  {
    id: 'prompts',
    header: 'Sheets requested',
    cell: ({ row }) => formatNumber(row.original.prompts),
    meta: num,
  },
];

export function RatingsView() {
  const { params, update } = useListParams(KEYS, parseRatingParams);
  const query = useQuery(ratingsQuery(params));

  return (
    <PageBody>
      <PageHeader
        title="Store rating"
        description="When the app asks for an App Store / Google Play rating, per arm of the review-prompt-timing A/B test. A moment counts when she finishes it or leaves after 15+ seconds; control asks after the 2nd counted moment, the test arm after the 1st."
      />
      <RangeTabs
        label="Range"
        value={params.range}
        options={RATING_RANGES.map((range) => ({
          value: range,
          label: RATING_RANGE_LABELS[range],
        }))}
        onChange={(range) => update({ range: unlessDefault(range, '30d') })}
      />
      {query.data ? (
        <Ratings data={query.data} label={RATING_RANGE_LABELS[params.range]} />
      ) : query.isError ? (
        <QueryError error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        <Skeleton className="h-96" />
      )}
    </PageBody>
  );
}

function Ratings({ data, label }: { data: RatingResult; label: string }) {
  if (!data.available) {
    return (
      <EmptyState title="Store rating tracking isn't set up on this database yet">
        The page reads <code>review_prompt_events</code> (migration{' '}
        <code>20261202010000_review_prompt_events</code>). It appears after that backend deploy.
      </EmptyState>
    );
  }
  const total = data.arms.reduce(
    (acc, a) => ({
      counted: acc.counted + a.counted_people,
      prompted: acc.prompted + a.prompted_people,
      prompts: acc.prompts + a.prompts,
      store: acc.store + a.store_opened,
    }),
    { counted: 0, prompted: 0, prompts: 0, store: 0 },
  );
  const now = Date.parse(data.generatedAt);
  return (
    <>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard
          label="People counted"
          value={formatNumber(total.counted)}
          hint="at least one moment finished or left after 15+ s"
        />
        <StatCard
          label="People asked"
          value={formatPercent(total.prompted, total.counted)}
          hint={`${formatNumber(total.prompted)} of ${formatNumber(total.counted)}`}
        />
        <StatCard
          label="Rating sheets requested"
          value={formatNumber(total.prompts)}
          hint="the store may not show every one"
        />
        <StatCard
          label={'"Rate Aura" taps'}
          value={formatNumber(total.store)}
          hint="opened the store page from Settings"
        />
      </div>

      <SectionCard title="By arm" description={label} flush>
        {data.arms.length === 0 ? (
          <div className="px-6 pb-6">
            <EmptyState title="No rating activity in this range" />
          </div>
        ) : (
          <DataTable
            plain
            columns={ARM_COLUMNS}
            data={data.arms}
            getRowId={(r) => r.variant}
            caption="Rating ask by arm"
          />
        )}
      </SectionCard>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <SectionCard title="By platform" description={label} flush>
          {data.platforms.length === 0 ? (
            <div className="px-6 pb-6">
              <EmptyState title="Nothing in this range" />
            </div>
          ) : (
            <DataTable
              plain
              columns={PLATFORM_COLUMNS}
              data={data.platforms}
              getRowId={(r) => `${r.variant}:${r.platform}`}
              caption="Rating ask by platform"
            />
          )}
        </SectionCard>
        <SectionCard title="By day" description={label} flush>
          {data.days.length === 0 ? (
            <div className="px-6 pb-6">
              <EmptyState title="Nothing in this range" />
            </div>
          ) : (
            <DataTable
              plain
              columns={DAY_COLUMNS}
              data={data.days}
              getRowId={(r) => `${r.day}:${r.variant}`}
              caption="Rating ask by day"
            />
          )}
        </SectionCard>
      </div>

      <SectionCard title="Reading the result">
        <div className="grid max-w-prose gap-3 text-sm text-muted-foreground">
          <p>
            Neither Apple nor Google tells the app whether someone rated, or even whether the sheet
            appeared (each store caps how often it shows). These numbers are when Aura{' '}
            <em>asked</em>. To judge the arms, compare the star ratings and rating counts in App
            Store Connect and Play Console over the same dates, alongside how many people each arm
            reached.
          </p>
          <p>
            The split is set in PostHog on the <code>review-prompt-timing</code> flag (created at
            100% control; set it to 50/50 to run the test). People with &quot;Share usage data&quot;
            off are not counted here.
          </p>
          <p>
            Last event:{' '}
            {data.lastEventAt ? (
              <Time iso={data.lastEventAt} timeZone="UTC" now={now} />
            ) : (
              'none yet'
            )}
          </p>
        </div>
      </SectionCard>
    </>
  );
}
