import type { Metadata } from 'next';

import { ColumnChart } from '@/components/charts';
import { AutoSubmitForm } from '@/components/client';
import { Badge, Card, EmptyState, PageHeader, StatCard, Time } from '@/components/ui';
import {
  blendedRoas,
  costPer,
  formatMoney,
  formatRate,
  formatRatio,
  inrPerUsd,
  parseAdsRange,
  rate,
  roas,
} from '@/lib/ads';
import { getAds } from '@/lib/ads-queries';
import { requireAdmin } from '@/lib/auth';
import { formatNumber } from '@/lib/format';
import type { RawSearchParams } from '@/lib/params';

export const metadata: Metadata = { title: 'Ads' };

const RANGE_LABELS = { '7d': 'Last 7 days', '28d': 'Last 28 days', custom: 'Custom' } as const;

/**
 * Ads (#46): what Meta spend buys. Read-only, from the tables the backend
 * crons fill (#44) and Android install attribution (#45). See
 * src/lib/ads-queries.ts for where every number comes from.
 */
export default async function AdsPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  await requireAdmin();
  const range = parseAdsRange(await searchParams);
  const data = await getAds(range);
  const fx = inrPerUsd(process.env.ADS_INR_PER_USD);
  const { totals, revenuecat } = data;
  const cur = totals.currency;
  const nothingYet = !data.ready.insights && !data.ready.revenuecat;
  const now = Date.parse(data.generatedAt);

  return (
    <>
      <PageHeader
        title="Ads"
        subtitle={
          <>
            {range.from} → {range.to} (UTC) · Meta data as of{' '}
            <Time iso={data.insightsAsOf} timeZone={data.timeZone} now={now} />
          </>
        }
      />

      <Card flush>
        <AutoSubmitForm action="/ads" className="filters">
          <label className="field">
            <span className="field-label">Range</span>
            <select className="input" name="range" defaultValue={range.key}>
              {(Object.keys(RANGE_LABELS) as (keyof typeof RANGE_LABELS)[]).map((k) => (
                <option key={k} value={k}>
                  {RANGE_LABELS[k]}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span className="field-label">From</span>
            <input className="input" type="date" name="from" defaultValue={range.from} />
          </label>
          <label className="field">
            <span className="field-label">To</span>
            <input className="input" type="date" name="to" defaultValue={range.to} />
          </label>
          <div className="filters-actions">
            <button type="submit" className="button button-primary">
              Apply
            </button>
          </div>
        </AutoSubmitForm>
      </Card>

      {nothingYet ? (
        <Card>
          <EmptyState title="No ads data yet">
            Run the migration <code>20261128000000_meta_ads_measurement</code> and set the backend
            Meta and RevenueCat keys (docs/growth/META-SETUP-GUIDE.md). The crons fill these tables
            every 6 hours (Meta) and nightly (RevenueCat).
          </EmptyState>
        </Card>
      ) : (
        <>
          <div className="stats">
            <StatCard
              label={`Spend (${cur})`}
              value={formatMoney(totals.spend, cur)}
              tone="ember"
            />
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
              tone="gold"
            />
            <StatCard
              label="Meta-reported subscribe value"
              value={formatMoney(totals.metaSubscribeValue, cur)}
              hint={`Meta ROAS ${formatRatio(roas(totals.metaSubscribeValue, totals.spend))} · ${formatNumber(
                totals.metaSubscribes,
              )} subscribes`}
            />
          </div>

          <Card
            title="Daily"
            description={`Spend (${cur}) against new trials and new subscribers (RevenueCat, all sources)`}
          >
            {data.days.every((d) => d.spend === 0 && d.trials === 0) ? (
              <EmptyState title="Nothing in this range" />
            ) : (
              <div className="grid grid-2">
                <ColumnChart
                  caption={`Meta spend per day, ${cur}`}
                  valueLabel={`spend (${cur})`}
                  data={data.days.map((d, i) => ({
                    key: d.date,
                    label:
                      i % Math.max(1, Math.ceil(data.days.length / 7)) === 0 ? d.date.slice(5) : '',
                    title: d.date,
                    value: Math.round(d.spend),
                  }))}
                />
                <ColumnChart
                  caption="New trials and new subscribers per day"
                  valueLabel="trials"
                  secondaryLabel="new subscribers"
                  data={data.days.map((d, i) => ({
                    key: d.date,
                    label:
                      i % Math.max(1, Math.ceil(data.days.length / 7)) === 0 ? d.date.slice(5) : '',
                    title: d.date,
                    value: d.trials,
                    secondary: d.newPaid,
                  }))}
                />
              </div>
            )}
          </Card>

          <Card title="Campaigns" description="Meta's attribution, per campaign" flush>
            {data.campaigns.length === 0 ? (
              <EmptyState title="No campaign data in this range" />
            ) : (
              <div className="table-wrap">
                <table className="table table-compact">
                  <thead>
                    <tr>
                      <th scope="col">Campaign</th>
                      <th scope="col">Platform</th>
                      <th scope="col" className="num">
                        Spend
                      </th>
                      <th scope="col" className="num">
                        Installs
                      </th>
                      <th scope="col" className="num">
                        Trials
                      </th>
                      <th scope="col" className="num">
                        Subscribes
                      </th>
                      <th scope="col" className="num">
                        Cost / trial
                      </th>
                      <th scope="col" className="num">
                        Cost / subscriber
                      </th>
                      <th scope="col" className="num">
                        Meta value
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.campaigns.map((c) => (
                      <tr key={c.campaignId}>
                        <td>
                          {c.campaignName || <span className="muted mono">{c.campaignId}</span>}
                        </td>
                        <td>
                          <Badge tone={c.platform === 'unknown' ? 'neutral' : 'olive'}>
                            {c.platform}
                          </Badge>
                        </td>
                        <td className="num">{formatMoney(c.spend, c.currency)}</td>
                        <td className="num">{formatNumber(c.installs)}</td>
                        <td className="num">{formatNumber(c.trials)}</td>
                        <td className="num">{formatNumber(c.subscribes)}</td>
                        <td className="num">
                          {formatMoney(costPer(c.spend, c.trials), c.currency)}
                        </td>
                        <td className="num">
                          {formatMoney(costPer(c.spend, c.subscribes), c.currency)}
                        </td>
                        <td className="num">{formatMoney(c.subscribeValue, c.currency)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <Card
            title="Android attribution"
            description="Users by Meta campaign, from the install referrer. Excludes sandbox purchases and internal accounts. Trial / paid read from each user's current subscription state."
            flush
          >
            {!data.ready.attribution || data.attribution.length === 0 ? (
              <EmptyState title="No attributed Android installs in this range" />
            ) : (
              <div className="table-wrap">
                <table className="table table-compact">
                  <thead>
                    <tr>
                      <th scope="col">Campaign</th>
                      <th scope="col" className="num">
                        Users
                      </th>
                      <th scope="col" className="num">
                        Started a trial
                      </th>
                      <th scope="col" className="num">
                        Trial rate
                      </th>
                      <th scope="col" className="num">
                        Paid
                      </th>
                      <th scope="col" className="num">
                        Paid rate
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.attribution.map((a) => (
                      <tr key={a.campaignId ?? 'none'}>
                        <td>
                          {a.campaignName ?? a.campaignId ?? <span className="muted">Unknown</span>}
                        </td>
                        <td className="num">{formatNumber(a.users)}</td>
                        <td className="num">{formatNumber(a.trials)}</td>
                        <td className="num">{formatRate(rate(a.trials, a.users))}</td>
                        <td className="num">{formatNumber(a.paid)}</td>
                        <td className="num">{formatRate(rate(a.paid, a.users))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <Card title="How to read this">
            <ul className="stack">
              <li>
                Meta numbers are Meta&apos;s attribution. iOS is aggregate (SKAN / AEM) and can
                change for up to 28 days; the backend re-reads the last 28 days nightly.
              </li>
              <li>RevenueCat numbers are every source, not only Meta.</li>
              <li>
                Spend is in the ad account&apos;s currency ({cur}); RevenueCat revenue is USD.
                Blended ROAS converts at ₹{fx} per $ (set <code>ADS_INR_PER_USD</code>).
              </li>
              <li>
                RevenueCat data as of{' '}
                <Time iso={data.revenuecatAsOf} timeZone={data.timeZone} now={now} />.
              </li>
            </ul>
          </Card>
        </>
      )}
    </>
  );
}
