'use client';

import { useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { Info, TriangleAlert } from 'lucide-react';
import Link from 'next/link';

import { StackedColumnChart } from '@/components/admin/charts';
import { PlanBadge, UserCell } from '@/components/admin/display';
import { EmptyState } from '@/components/admin/empty-state';
import { RangeTabs } from '@/components/admin/filters';
import { PageBody, PageHeader } from '@/components/admin/page-header';
import { QueryError } from '@/components/admin/query-error';
import { SectionCard } from '@/components/admin/section-card';
import { StatCard, StatGrid } from '@/components/admin/stat-card';
import { DataTable } from '@/components/data-table/data-table';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { unlessDefault, useListParams } from '@/hooks/use-list-params';
import { artifactLabel } from '@/lib/ai-usage';
import { formatNumber } from '@/lib/format';
import {
  deriveProfit,
  formatMoney,
  formatShare,
  HEALTH_LABELS,
  marginHealth,
  parseProfitParams,
  PERIOD_COUNT,
  PERIOD_LABELS,
  periodLabel,
  PERIODS,
  STORE_FEE,
  totalOf,
  type Health,
  type Period,
  type ProfitMetrics,
} from '@/lib/profit';
import type { ProfitArtifactRow, ProfitResult, ProfitUserRow } from '@/lib/queries';
import { cn } from '@/lib/utils';
import { profitQuery } from '@/queries/profit';

import { OfferSuggestions } from './offer-suggestions';

const KEYS = ['period'] as const;
const num = { className: 'text-right tabular-nums whitespace-nowrap' };

const HEALTH_CLASS: Record<Health, string> = {
  good: 'border-transparent bg-emerald-600/15 text-emerald-700 dark:text-emerald-400',
  watch: 'border-transparent bg-amber-500/15 text-amber-700 dark:text-amber-400',
  loss: 'border-transparent bg-red-600/15 text-red-700 dark:text-red-400',
  none: 'border-transparent bg-muted text-muted-foreground',
};

function MarginBadge({ margin }: { margin: number | null }) {
  const health = marginHealth(margin);
  return (
    <Badge variant="outline" className={HEALTH_CLASS[health]}>
      {margin === null ? HEALTH_LABELS.none : `${formatShare(margin)} · ${HEALTH_LABELS[health]}`}
    </Badge>
  );
}

function Money({ value, signed = false }: { value: number | null; signed?: boolean }) {
  return (
    <span className={cn(signed && value !== null && value < 0 && 'text-red-600 dark:text-red-400')}>
      {formatMoney(value)}
    </span>
  );
}

export function ProfitView() {
  const { params, update } = useListParams(KEYS, parseProfitParams);
  const query = useQuery(profitQuery(params));

  return (
    <PageBody>
      <PageHeader
        title="Profit"
        description={
          <>
            Revenue against what the AI costs us, so prices and offers never run at a loss. Costs
            per call are on{' '}
            <Link href="/ai-usage" className="underline underline-offset-4">
              AI usage
            </Link>{' '}
            and{' '}
            <Link href="/costs" className="underline underline-offset-4">
              Voice &amp; storage
            </Link>
            .
          </>
        }
      />
      <RangeTabs
        label="Period"
        value={params.period}
        options={PERIODS.map((p) => ({ value: p, label: PERIOD_LABELS[p] }))}
        onChange={(period) => update({ period: unlessDefault(period, 'month') })}
      />
      {query.data ? (
        <Profit data={query.data} period={params.period} />
      ) : query.isError ? (
        <QueryError error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        <div className="grid gap-4">
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-72 w-full" />
        </div>
      )}
    </PageBody>
  );
}

function Profit({ data, period }: { data: ProfitResult; period: Period }) {
  const rows = data.rows.map(deriveProfit);
  const current = rows.at(-1);
  const total = deriveProfit(totalOf(data.rows));
  const span = `the last ${PERIOD_COUNT[period]} ${period}s`;

  return (
    <>
      {data.sources.revenueRows === 0 ? (
        <Alert>
          <TriangleAlert aria-hidden />
          <AlertTitle>No revenue yet</AlertTitle>
          <AlertDescription>
            Revenue comes from RevenueCat, synced daily by the backend. It needs
            REVENUECAT_V2_SECRET_KEY (a v2 key with Charts read) and REVENUECAT_PROJECT_ID set on
            Hostinger. Until then profit and margin can&apos;t be worked out; costs and usage are
            real.
          </AlertDescription>
        </Alert>
      ) : null}

      <StatGrid>
        <StatCard
          label={`Revenue · ${span}`}
          value={formatMoney(total.revenue)}
          hint={`${formatMoney(total.netRevenue)} after the stores' ${formatShare(STORE_FEE)}`}
        />
        <StatCard
          label="AI cost"
          value={formatMoney(total.cost)}
          hint={`OpenAI ${formatMoney(total.llmCost)} · Voice ${formatMoney(total.voiceCost)}`}
        />
        <StatCard
          label="Profit"
          value={<Money value={total.profit} signed />}
          hint={<MarginBadge margin={total.margin} />}
        />
        <StatCard
          label="Cost per moment"
          value={formatMoney(total.costPerMoment)}
          hint={`${formatNumber(total.moments)} moments made`}
        />
      </StatGrid>

      <StatGrid>
        <StatCard
          label="Paying subscriptions"
          value={total.paying === null ? '—' : formatNumber(total.paying)}
          hint={`${formatNumber(total.newPaid)} new paid · ${formatNumber(total.newTrials)} new trials`}
        />
        <StatCard
          label="Revenue per paying user"
          value={formatMoney(current?.revenuePerPaying ?? null)}
          hint={`This ${period}, after store fees`}
        />
        <StatCard
          label="AI cost per paying user"
          value={formatMoney(current?.costPerPaying ?? null)}
          hint={`This ${period} · per active user ${formatMoney(current?.costPerActiveUser ?? null)}`}
        />
        <StatCard
          label="Biggest safe discount"
          value={formatShare(current?.maxDiscount ?? null)}
          hint="Off what a paying user brings in, before AI cost exceeds it"
        />
      </StatGrid>

      <div className="grid gap-4 lg:grid-cols-2">
        <SectionCard title="Revenue" description={`After store fees, per ${period}`}>
          <StackedColumnChart
            caption={`Net revenue per ${period}`}
            format={(v) => formatMoney(v)}
            series={[{ key: 'net', label: 'Net revenue', slot: 2 }]}
            data={rows.map((r) => ({
              key: r.start,
              label: periodLabel(r.start, period),
              title: periodLabel(r.start, period),
              segments: [{ key: 'net', value: r.netRevenue }],
              total: r.netRevenue,
            }))}
          />
        </SectionCard>
        <SectionCard title="AI cost" description={`OpenAI and voice, per ${period}`}>
          <StackedColumnChart
            caption={`AI cost per ${period}`}
            format={(v) => formatMoney(v)}
            series={[
              { key: 'llm', label: 'OpenAI', slot: 1 },
              { key: 'voice', label: 'Voice', slot: 4 },
            ]}
            data={rows.map((r) => ({
              key: r.start,
              label: periodLabel(r.start, period),
              title: periodLabel(r.start, period),
              segments: [
                { key: 'llm', value: r.llmCost },
                { key: 'voice', value: r.voiceCost },
              ],
              total: r.cost,
            }))}
          />
        </SectionCard>
      </div>

      <SectionCard
        flush
        title={`${PERIOD_LABELS[period]} breakdown`}
        description="Newest first. Margin is profit over revenue after store fees; hosting and storage aren't included."
      >
        <DataTable
          plain
          columns={periodColumns(period)}
          data={[...rows].reverse()}
          getRowId={(r) => r.start}
          caption={`${PERIOD_LABELS[period]} revenue, cost and usage`}
        />
      </SectionCard>

      <OfferSuggestions stats={data.costStats} />

      <div className="grid gap-4 lg:grid-cols-2">
        <SectionCard
          flush
          title="What each kind of moment costs"
          description={`Over ${span}: OpenAI writing plus voice, per finished one`}
        >
          {data.byArtifact.length === 0 ? (
            <div className="px-6 pb-6">
              <EmptyState title="Nothing generated yet" />
            </div>
          ) : (
            <DataTable
              plain
              columns={ARTIFACT_COLUMNS}
              data={data.byArtifact}
              getRowId={(r) => r.artifact}
              caption="Cost by kind of generation"
            />
          )}
        </SectionCard>
        <SectionCard
          flush
          title="Who costs the most"
          description={`Over ${span}, with their plan, so offers go where they pay back`}
        >
          {data.topUsers.length === 0 ? (
            <div className="px-6 pb-6">
              <EmptyState title="No usage yet" />
            </div>
          ) : (
            <DataTable
              plain
              columns={USER_COLUMNS}
              data={data.topUsers}
              getRowId={(r) => r.user_id}
              caption="Users by AI cost"
            />
          )}
        </SectionCard>
      </div>

      <p className="flex items-start gap-2 text-xs text-muted-foreground">
        <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
        Voice cost is Inworld’s list price per character plus ElevenLabs credits at the Starter
        price ($5 / 30,000), both set by the backend. Revenue is RevenueCat&apos;s, before the App
        Store and Google Play take {formatShare(STORE_FEE)}. Sandbox (test) purchases are not in
        RevenueCat&apos;s revenue.
      </p>
    </>
  );
}

function periodColumns(period: Period): ColumnDef<ProfitMetrics>[] {
  return [
    {
      id: 'period',
      header: 'Period',
      cell: ({ row }) => periodLabel(row.original.start, period),
      meta: { className: 'whitespace-nowrap font-medium' },
    },
    {
      id: 'revenue',
      header: 'Revenue',
      cell: ({ row }) => formatMoney(row.original.revenue),
      meta: num,
    },
    {
      id: 'llm',
      header: 'OpenAI',
      cell: ({ row }) => formatMoney(row.original.llmCost),
      meta: num,
    },
    {
      id: 'voice',
      header: 'Voice',
      cell: ({ row }) => formatMoney(row.original.voiceCost),
      meta: num,
    },
    {
      id: 'profit',
      header: 'Profit',
      cell: ({ row }) => <Money value={row.original.profit} signed />,
      meta: num,
    },
    {
      id: 'margin',
      header: 'Margin',
      cell: ({ row }) => <MarginBadge margin={row.original.margin} />,
    },
    {
      id: 'moments',
      header: 'Moments',
      cell: ({ row }) => formatNumber(row.original.moments),
      meta: num,
    },
    {
      id: 'users',
      header: 'Active / paying',
      cell: ({ row }) =>
        `${formatNumber(row.original.activeUsers)} / ${row.original.paying === null ? '—' : formatNumber(row.original.paying)}`,
      meta: num,
    },
    {
      id: 'perMoment',
      header: 'Cost / moment',
      cell: ({ row }) => formatMoney(row.original.costPerMoment),
      meta: num,
    },
    {
      id: 'perPaying',
      header: 'Cost / revenue per payer',
      cell: ({ row }) =>
        `${formatMoney(row.original.costPerPaying)} / ${formatMoney(row.original.revenuePerPaying)}`,
      meta: num,
    },
    {
      id: 'discount',
      header: 'Safe discount',
      cell: ({ row }) => formatShare(row.original.maxDiscount),
      meta: num,
    },
  ];
}

const ARTIFACT_COLUMNS: ColumnDef<ProfitArtifactRow>[] = [
  { id: 'kind', header: 'Kind', cell: ({ row }) => artifactLabel(row.original.artifact) },
  { id: 'made', header: 'Made', cell: ({ row }) => formatNumber(row.original.made), meta: num },
  { id: 'llm', header: 'OpenAI', cell: ({ row }) => formatMoney(row.original.llmCost), meta: num },
  {
    id: 'voice',
    header: 'Voice',
    cell: ({ row }) => formatMoney(row.original.voiceCost),
    meta: num,
  },
  {
    id: 'each',
    header: 'Each',
    cell: ({ row }) => {
      const r = row.original;
      return r.made > 0 ? formatMoney((r.llmCost + r.voiceCost) / r.made) : '—';
    },
    meta: num,
  },
];

const USER_COLUMNS: ColumnDef<ProfitUserRow>[] = [
  {
    id: 'user',
    header: 'User',
    cell: ({ row }) => (
      <UserCell id={row.original.user_id} name={row.original.name} email={row.original.email} />
    ),
  },
  { id: 'plan', header: 'Plan', cell: ({ row }) => <PlanBadge plan={row.original.plan} /> },
  {
    id: 'moments',
    header: 'Moments',
    cell: ({ row }) => formatNumber(row.original.moments),
    meta: num,
  },
  {
    id: 'cost',
    header: 'AI cost',
    cell: ({ row }) => formatMoney(row.original.llmCost + row.original.voiceCost),
    meta: num,
  },
];
