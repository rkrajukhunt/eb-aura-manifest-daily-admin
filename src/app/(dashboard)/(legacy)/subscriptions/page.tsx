import type { Metadata } from 'next';
import Link from 'next/link';

import { Pagination } from '@/components/pagination';
import {
  Badge,
  Card,
  EmptyState,
  PageHeader,
  PlanBadge,
  StatCard,
  Time,
  UserCell,
} from '@/components/ui';
import { requireAdmin } from '@/lib/auth';
import { formatDate, formatNumber } from '@/lib/format';
import { getSubscriptions } from '@/lib/queries';
import {
  daysUntil,
  parseSubscriptionParams,
  rcEventLabel,
  SUB_SEGMENT_HINTS,
  SUB_SEGMENT_LABELS,
  SUB_SEGMENTS,
  type RawParams,
  type SubSegment,
} from '@/lib/subscriptions';

export const metadata: Metadata = { title: 'Subscriptions' };

/** The tiles across the top, in the order support asks about them. */
const TILES: { segment: SubSegment; tone: 'default' | 'ember' | 'gold' }[] = [
  { segment: 'active', tone: 'ember' },
  { segment: 'trial', tone: 'default' },
  { segment: 'paying', tone: 'default' },
  { segment: 'cancelling', tone: 'gold' },
  { segment: 'billing', tone: 'gold' },
  { segment: 'expiring', tone: 'default' },
  { segment: 'lapsed', tone: 'default' },
];

function segmentHref(segment: SubSegment): string {
  return segment === 'active' ? '/subscriptions' : `/subscriptions?segment=${segment}`;
}

function endsLabel(iso: string | null, now: number): string | null {
  const days = daysUntil(iso, now);
  if (days === null) return null;
  if (days < 0) return `${formatNumber(-days)}d ago`;
  if (days === 0) return 'today';
  return `in ${formatNumber(days)}d`;
}

export default async function SubscriptionsPage({
  searchParams,
}: {
  searchParams: Promise<RawParams>;
}) {
  await requireAdmin();
  const params = parseSubscriptionParams(await searchParams);
  const data = await getSubscriptions(params);
  const { counts, timeZone } = data;
  const now = Date.parse(data.generatedAt);

  return (
    <>
      <PageHeader
        title="Subscriptions"
        subtitle="From the subscription mirror (RevenueCat webhooks). Sandbox purchases and internal accounts are kept out of every number except Test. For the full event history, open the customer in RevenueCat."
      />

      <div className="stats">
        {TILES.map(({ segment, tone }) => (
          <StatCard
            key={segment}
            label={SUB_SEGMENT_LABELS[segment]}
            value={formatNumber(counts[segment])}
            href={segmentHref(segment)}
            hint={SUB_SEGMENT_HINTS[segment]}
            tone={tone}
          />
        ))}
      </div>

      <Card
        title="Active by product"
        description="Premium and trial right now, real customers only"
        flush
      >
        {data.products.length === 0 ? (
          <EmptyState title="No active subscriptions" />
        ) : (
          <div className="table-wrap">
            <table className="table table-compact">
              <thead>
                <tr>
                  <th scope="col">Product</th>
                  <th scope="col" className="num">
                    Trial
                  </th>
                  <th scope="col" className="num">
                    Paid
                  </th>
                  <th scope="col" className="num">
                    Auto-renew on
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.products.map((product) => (
                  <tr key={product.product_id ?? 'none'}>
                    <td className="mono">
                      {product.product_id ?? <span className="muted">No product id</span>}
                    </td>
                    <td className="num">{formatNumber(product.trial)}</td>
                    <td className="num">{formatNumber(product.premium)}</td>
                    <td className="num">{formatNumber(product.renewing)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <nav className="chips" aria-label="Segment">
        {SUB_SEGMENTS.map((segment) => (
          <Link
            key={segment}
            href={segmentHref(segment)}
            className={`chip${params.segment === segment ? ' chip-active' : ''}`}
            aria-current={params.segment === segment ? 'true' : undefined}
          >
            {SUB_SEGMENT_LABELS[segment]} · {formatNumber(counts[segment])}
          </Link>
        ))}
      </nav>

      <Card
        title={SUB_SEGMENT_LABELS[params.segment]}
        description={SUB_SEGMENT_HINTS[params.segment]}
        flush
      >
        {data.total === 0 ? (
          <EmptyState title="Nobody here right now" />
        ) : (
          <>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th scope="col">User</th>
                    <th scope="col">Plan</th>
                    <th scope="col">Product</th>
                    <th scope="col">Ends</th>
                    <th scope="col">Auto-renew</th>
                    <th scope="col">Last store event</th>
                  </tr>
                </thead>
                <tbody>
                  {data.rows.map((row) => (
                    <tr key={row.user_id}>
                      <td>
                        <UserCell id={row.user_id} name={row.name} email={row.email} />
                      </td>
                      <td>
                        <span className="badges">
                          <PlanBadge plan={row.plan} />
                          {row.is_sandbox ? <Badge>Sandbox</Badge> : null}
                          {row.last_event === 'BILLING_ISSUE' ? (
                            <Badge tone="danger">Billing issue</Badge>
                          ) : null}
                        </span>
                      </td>
                      <td>
                        <span className="mono small">{row.product_id ?? '—'}</span>
                        {row.period_type ? (
                          <span className="muted small block">{row.period_type}</span>
                        ) : null}
                      </td>
                      <td className="nowrap">
                        {row.plan === 'lapsed' ? (
                          row.lapsed_at ? (
                            <span title={formatDate(row.lapsed_at, timeZone)}>
                              lapsed {endsLabel(row.lapsed_at, now)}
                            </span>
                          ) : (
                            <span className="muted">—</span>
                          )
                        ) : row.expires_at ? (
                          <>
                            {formatDate(row.expires_at, timeZone)}
                            <span className="muted small block">
                              {endsLabel(row.expires_at, now)}
                            </span>
                          </>
                        ) : (
                          <span className="muted">No expiry</span>
                        )}
                      </td>
                      <td>{row.will_renew ? 'On' : <span className="muted">Off</span>}</td>
                      <td className="nowrap">
                        {row.last_event ? (
                          <>
                            {rcEventLabel(row.last_event)}
                            <span className="muted small block">
                              <Time iso={row.last_event_at} timeZone={timeZone} now={now} />
                            </span>
                          </>
                        ) : (
                          <span className="muted">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination
              page={params.page}
              pageSize={data.pageSize}
              total={data.total}
              basePath="/subscriptions"
              params={{ segment: params.segment === 'active' ? undefined : params.segment }}
            />
          </>
        )}
      </Card>
    </>
  );
}
