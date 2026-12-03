'use client';

import { useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';

import { ColumnChart } from '@/components/admin/charts';
import { Time } from '@/components/admin/display';
import { EmptyState } from '@/components/admin/empty-state';
import { FilterBar, FilterSelect } from '@/components/admin/filters';
import { PageBody, PageHeader } from '@/components/admin/page-header';
import { QueryError } from '@/components/admin/query-error';
import { SectionCard } from '@/components/admin/section-card';
import { StatCard } from '@/components/admin/stat-card';
import { DataTable } from '@/components/data-table/data-table';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { useListParams } from '@/hooks/use-list-params';
import {
  blendedRoas,
  costPer,
  formatMoney,
  formatRate,
  formatRatio,
  parseAdsRange,
  rate,
  roas,
  type AdsRangeKey,
} from '@/lib/ads';
import { formatNumber } from '@/lib/format';
import type { AdsPageData } from '@/lib/loaders';
import { adsQuery } from '@/queries/ads';

import { SyncAdsButton } from './sync-button';

const KEYS = ['range', 'from', 'to'] as const;
const RANGE_LABELS: Record<AdsRangeKey, string> = {
  '7d': 'Last 7 days',
  '28d': 'Last 28 days',
  custom: 'Custom',
};
const num = { className: 'text-right tabular-nums' };

type Campaign = AdsPageData['campaigns'][number];
type Attribution = AdsPageData['attribution'][number];

const CAMPAIGN_COLUMNS: ColumnDef<Campaign>[] = [
  {
    id: 'campaign',
    header: 'Campaign',
    cell: ({ row }) =>
      row.original.campaignName || (
        <span className="font-mono text-xs text-muted-foreground">{row.original.campaignId}</span>
      ),
    meta: { className: 'min-w-48' },
  },
  {
    id: 'platform',
    header: 'Platform',
    cell: ({ row }) => (
      <Badge variant={row.original.platform === 'unknown' ? 'outline' : 'secondary'}>
        {row.original.platform}
      </Badge>
    ),
  },
  {
    id: 'spend',
    header: 'Spend',
    cell: ({ row }) => formatMoney(row.original.spend, row.original.currency),
    meta: num,
  },
  {
    id: 'installs',
    header: 'Installs',
    cell: ({ row }) => formatNumber(row.original.installs),
    meta: num,
  },
  {
    id: 'trials',
    header: 'Trials',
    cell: ({ row }) => formatNumber(row.original.trials),
    meta: num,
  },
  {
    id: 'subscribes',
    header: 'Subscribes',
    cell: ({ row }) => formatNumber(row.original.subscribes),
    meta: num,
  },
  {
    id: 'cpt',
    header: 'Cost / trial',
    cell: ({ row: { original: c } }) => formatMoney(costPer(c.spend, c.trials), c.currency),
    meta: num,
  },
  {
    id: 'cps',
    header: 'Cost / subscriber',
    cell: ({ row: { original: c } }) => formatMoney(costPer(c.spend, c.subscribes), c.currency),
    meta: num,
  },
  {
    id: 'value',
    header: 'Meta value',
    cell: ({ row }) => formatMoney(row.original.subscribeValue, row.original.currency),
    meta: num,
  },
];

const ATTRIBUTION_COLUMNS: ColumnDef<Attribution>[] = [
  {
    id: 'campaign',
    header: 'Campaign',
    cell: ({ row: { original: a } }) =>
      a.campaignName ?? a.campaignId ?? <span className="text-muted-foreground">Unknown</span>,
  },
  { id: 'users', header: 'Users', cell: ({ row }) => formatNumber(row.original.users), meta: num },
  {
    id: 'trials',
    header: 'Started a trial',
    cell: ({ row }) => formatNumber(row.original.trials),
    meta: num,
  },
  {
    id: 'trialRate',
    header: 'Trial rate',
    cell: ({ row }) => formatRate(rate(row.original.trials, row.original.users)),
    meta: num,
  },
  { id: 'paid', header: 'Paid', cell: ({ row }) => formatNumber(row.original.paid), meta: num },
  {
    id: 'paidRate',
    header: 'Paid rate',
    cell: ({ row }) => formatRate(rate(row.original.paid, row.original.users)),
    meta: num,
  },
];

export function AdsView() {
  const { params: range, update } = useListParams(KEYS, parseAdsRange);
  const query = useQuery(adsQuery(range));
  const data = query.data;
  const setDay = (key: 'from' | 'to', value: string) =>
    update({ range: 'custom', from: range.from, to: range.to, [key]: value || null });

  return (
    <PageBody>
      <PageHeader
        title="Ads"
        actions={<SyncAdsButton />}
        description={
          <>
            {range.from} → {range.to} (UTC)
            {data ? (
              <>
                {' '}
                · Meta data as of{' '}
                <Time
                  iso={data.insightsAsOf}
                  timeZone={data.timeZone}
                  now={Date.parse(data.generatedAt)}
                />
              </>
            ) : null}
          </>
        }
      />
      <FilterBar>
        <FilterSelect
          label="Range"
          value={range.key}
          options={(Object.keys(RANGE_LABELS) as AdsRangeKey[]).map((k) => ({
            value: k,
            label: RANGE_LABELS[k],
          }))}
          onChange={(key) =>
            key === 'custom'
              ? update({ range: key, from: range.from, to: range.to })
              : update({ range: key === '7d' ? null : key, from: null, to: null })
          }
        />
        <Input
          type="date"
          aria-label="From (UTC day)"
          value={range.from}
          max={range.to}
          onChange={(e) => setDay('from', e.target.value)}
          className="h-8 w-40"
        />
        <span className="text-sm text-muted-foreground">to</span>
        <Input
          type="date"
          aria-label="To (UTC day)"
          value={range.to}
          min={range.from}
          onChange={(e) => setDay('to', e.target.value)}
          className="h-8 w-40"
        />
      </FilterBar>
      {data ? (
        <Ads data={data} dimmed={query.isPlaceholderData} />
      ) : query.isError ? (
        <QueryError error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        <Skeleton className="h-96" />
      )}
    </PageBody>
  );
}

function Ads({ data, dimmed }: { data: AdsPageData; dimmed: boolean }) {
  const { totals, revenuecat, inrPerUsd: fx } = data;
  const cur = totals.currency;
  const now = Date.parse(data.generatedAt);

  if (!data.ready.insights && !data.ready.revenuecat) {
    return (
      <SectionCard title="Ads">
        <EmptyState title="No ads data yet">
          Run the migration <code>20261128000000_meta_ads_measurement</code> and set the backend
          Meta and RevenueCat keys (docs/growth/META-SETUP-GUIDE.md). The crons fill these tables
          every 6 hours (Meta) and nightly (RevenueCat).
        </EmptyState>
      </SectionCard>
    );
  }

  const tick = (i: number, date: string) =>
    i % Math.max(1, Math.ceil(data.days.length / 7)) === 0 ? date.slice(5) : '';

  return (
    <div
      className={
        dimmed ? 'grid grid-cols-1 gap-6 opacity-60 transition-opacity' : 'grid grid-cols-1 gap-6'
      }
    >
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
        <StatCard label={`Spend (${cur})`} value={formatMoney(totals.spend, cur)} />
        <StatCard
          label="Meta installs"
          value={formatNumber(totals.installs)}
          hint={`${formatMoney(costPer(totals.spend, totals.installs), cur)} per install`}
        />
        <StatCard
          label="Signups (all sources)"
          value={formatNumber(data.signups)}
          hint={`${formatMoney(costPer(totals.spend, data.signups), cur)} blended per signup`}
        />
        <StatCard
          label="Trials"
          value={`${formatNumber(totals.metaTrials)} Meta · ${formatNumber(revenuecat.trials)} all`}
          hint={`${formatMoney(costPer(totals.spend, totals.metaTrials), cur)} per Meta trial · ${formatMoney(
            costPer(totals.spend, revenuecat.trials),
            cur,
          )} blended`}
        />
        <StatCard
          label="New subscribers (all)"
          value={formatNumber(revenuecat.newPaid)}
          hint={`${formatMoney(costPer(totals.spend, revenuecat.newPaid), cur)} blended per subscriber`}
        />
        <StatCard
          label="Revenue (USD, all sources)"
          value={formatMoney(revenuecat.revenueUsd, 'USD')}
          hint={`Blended ROAS ${formatRatio(blendedRoas(revenuecat.revenueUsd, totals.spend, fx))} at ₹${fx}/$`}
        />
        <StatCard
          label="Meta-reported subscribe value"
          value={formatMoney(totals.metaSubscribeValue, cur)}
          hint={`Meta ROAS ${formatRatio(roas(totals.metaSubscribeValue, totals.spend))} · ${formatNumber(
            totals.metaSubscribes,
          )} subscribes`}
        />
      </div>

      <SectionCard
        title="Daily"
        description={`Spend (${cur}) against new trials and new subscribers (RevenueCat, all sources)`}
      >
        {data.days.every((d) => d.spend === 0 && d.trials === 0) ? (
          <EmptyState title="Nothing in this range" />
        ) : (
          <div className="grid gap-6 lg:grid-cols-2">
            <ColumnChart
              caption={`Meta spend per day, ${cur}`}
              valueLabel={`Spend (${cur})`}
              data={data.days.map((d, i) => ({
                key: d.date,
                label: tick(i, d.date),
                title: d.date,
                value: Math.round(d.spend),
              }))}
            />
            <ColumnChart
              caption="New trials and new subscribers per day"
              valueLabel="Trials"
              secondaryLabel="New subscribers"
              data={data.days.map((d, i) => ({
                key: d.date,
                label: tick(i, d.date),
                title: d.date,
                value: d.trials,
                secondary: d.newPaid,
              }))}
            />
          </div>
        )}
      </SectionCard>

      <SectionCard title="Campaigns" description="Meta's attribution, per campaign" flush>
        {data.campaigns.length === 0 ? (
          <div className="px-6 pb-6">
            <EmptyState title="No campaign data in this range" />
          </div>
        ) : (
          <DataTable
            plain
            columns={CAMPAIGN_COLUMNS}
            data={data.campaigns}
            getRowId={(c) => c.campaignId}
            caption="Campaigns"
          />
        )}
      </SectionCard>

      <SectionCard
        title="Android attribution"
        description="Users by Meta campaign, from the install referrer. Excludes sandbox purchases and internal accounts. Trial / paid read from each user's current subscription state."
        flush
      >
        {!data.ready.attribution || data.attribution.length === 0 ? (
          <div className="px-6 pb-6">
            <EmptyState title="No attributed Android installs in this range" />
          </div>
        ) : (
          <DataTable
            plain
            columns={ATTRIBUTION_COLUMNS}
            data={data.attribution}
            getRowId={(a) => a.campaignId ?? 'none'}
            caption="Android attribution"
          />
        )}
      </SectionCard>

      <SectionCard title="How to read this">
        <ul className="grid list-disc gap-2 pl-5 text-sm text-muted-foreground">
          <li>
            Meta numbers are Meta&apos;s attribution. iOS is aggregate (SKAN / AEM) and can change
            for up to 28 days; the backend re-reads the last 28 days nightly.
          </li>
          <li>RevenueCat numbers are every source, not only Meta.</li>
          <li>
            Spend is in the ad account&apos;s currency ({cur}); RevenueCat revenue is USD. Blended
            ROAS converts at ₹{fx} per $ (set <code>ADS_INR_PER_USD</code>).
          </li>
          <li>
            RevenueCat data as of{' '}
            <Time iso={data.revenuecatAsOf} timeZone={data.timeZone} now={now} />.
          </li>
        </ul>
      </SectionCard>
    </div>
  );
}
