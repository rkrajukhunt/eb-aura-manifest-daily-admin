'use client';

import { useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';

import { PlanBadge, Time, UserCell } from '@/components/admin/display';
import { EmptyState } from '@/components/admin/empty-state';
import { CardFooterPager, SubLine } from '@/components/admin/list-rows';
import { PageBody, PageHeader } from '@/components/admin/page-header';
import { QueryError } from '@/components/admin/query-error';
import { SectionCard } from '@/components/admin/section-card';
import { StatCard } from '@/components/admin/stat-card';
import { DataTable } from '@/components/data-table/data-table';
import { DataTablePagination } from '@/components/data-table/pagination';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { unlessDefault, useListParams } from '@/hooks/use-list-params';
import { formatDate, formatNumber } from '@/lib/format';
import { planForProduct, planPriceLabel } from '@/lib/pricing';
import type { Subscriptions } from '@/lib/queries';
import {
  daysUntil,
  parseSubscriptionParams,
  rcEventLabel,
  SUB_SEGMENT_HINTS,
  SUB_SEGMENT_LABELS,
  SUB_SEGMENTS,
} from '@/lib/subscriptions';
import { subscriptionsQuery } from '@/queries/subscriptions';

const KEYS = ['segment', 'page'] as const;

/** One tile per segment, in the order support asks about them; each one filters the list. */
const TILES = SUB_SEGMENTS;

type Row = Subscriptions['rows'][number];
type Product = Subscriptions['products'][number];

function endsLabel(iso: string | null, now: number): string | null {
  const days = daysUntil(iso, now);
  if (days === null) return null;
  if (days < 0) return `${formatNumber(-days)}d ago`;
  if (days === 0) return 'today';
  return `in ${formatNumber(days)}d`;
}

export function SubscriptionsView() {
  const { params, update } = useListParams(KEYS, parseSubscriptionParams);
  const query = useQuery(subscriptionsQuery(params));
  const data = query.data;

  return (
    <PageBody>
      <PageHeader
        title="Subscriptions"
        description="From the subscription mirror (RevenueCat webhooks). Sandbox purchases and team accounts are kept out of every number except Test, unless the team member pays for a real plan (badge: Team). For the full event history, open the customer in RevenueCat."
      />
      {data ? (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {TILES.map((segment) => (
              <StatCard
                key={segment}
                label={SUB_SEGMENT_LABELS[segment]}
                value={formatNumber(data.counts[segment])}
                hint={SUB_SEGMENT_HINTS[segment]}
                active={params.segment === segment}
                onSelect={() => update({ segment: unlessDefault(segment, 'active') })}
              />
            ))}
          </div>

          <SectionCard
            title={SUB_SEGMENT_LABELS[params.segment]}
            description={SUB_SEGMENT_HINTS[params.segment]}
            flush
          >
            {data.total === 0 ? (
              <div className="px-6 pb-6">
                <EmptyState title="Nobody here right now" />
              </div>
            ) : (
              <>
                <DataTable
                  plain
                  columns={rowColumns(data)}
                  data={data.rows}
                  getRowId={(row) => row.user_id}
                  caption={SUB_SEGMENT_LABELS[params.segment]}
                  className={query.isPlaceholderData ? 'opacity-60 transition-opacity' : ''}
                />
                <CardFooterPager>
                  <DataTablePagination
                    page={params.page}
                    pageSize={data.pageSize}
                    total={data.total}
                  />
                </CardFooterPager>
              </>
            )}
          </SectionCard>

          <SectionCard
            title="Active by product"
            description="Premium and trial right now, real customers only"
            flush
          >
            {data.products.length === 0 ? (
              <div className="px-6 pb-6">
                <EmptyState title="No active subscriptions" />
              </div>
            ) : (
              <DataTable
                plain
                columns={PRODUCT_COLUMNS}
                data={data.products}
                getRowId={(p) => p.product_id ?? 'none'}
                caption="Active subscriptions by product"
              />
            )}
          </SectionCard>
        </>
      ) : query.isError ? (
        <QueryError error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        <div className="grid gap-4">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {Array.from({ length: 8 }, (_, i) => (
              <Skeleton key={i} className="h-28" />
            ))}
          </div>
          <Skeleton className="h-96" />
        </div>
      )}
    </PageBody>
  );
}

const num = { className: 'text-right tabular-nums' };

/** "Monthly" over "$14.99 / month": the plan's US list price, not what she paid in her store. */
function BillingCell({ productId }: { productId: string | null }) {
  const plan = planForProduct(productId);
  if (!plan) return <span className="text-muted-foreground">—</span>;
  return (
    <span className="grid" title="US App Store list price. The store charges her local price.">
      <span className="font-medium">{plan.label}</span>
      <SubLine>{planPriceLabel(plan)}</SubLine>
    </span>
  );
}

const PRODUCT_COLUMNS: ColumnDef<Product>[] = [
  {
    accessorKey: 'product_id',
    header: 'Product',
    cell: ({ row }) =>
      row.original.product_id ? (
        <span className="font-mono text-xs">{row.original.product_id}</span>
      ) : (
        <span className="text-muted-foreground">No product id</span>
      ),
  },
  {
    id: 'billing',
    header: 'Billing',
    cell: ({ row }) => <BillingCell productId={row.original.product_id} />,
    meta: { className: 'whitespace-nowrap' },
  },
  {
    accessorKey: 'trial',
    header: 'Trial',
    cell: (c) => formatNumber(c.row.original.trial),
    meta: num,
  },
  {
    accessorKey: 'premium',
    header: 'Paid',
    cell: (c) => formatNumber(c.row.original.premium),
    meta: num,
  },
  {
    accessorKey: 'renewing',
    header: 'Auto-renew on',
    cell: (c) => formatNumber(c.row.original.renewing),
    meta: num,
  },
];

function rowColumns(data: Subscriptions): ColumnDef<Row>[] {
  const { timeZone } = data;
  const now = Date.parse(data.generatedAt);
  return [
    {
      id: 'user',
      header: 'User',
      cell: ({ row }) => (
        <UserCell id={row.original.user_id} name={row.original.name} email={row.original.email} />
      ),
      meta: { className: 'min-w-56' },
    },
    {
      id: 'plan',
      header: 'Plan',
      cell: ({ row }) => (
        <span className="flex flex-wrap items-center gap-1">
          <PlanBadge plan={row.original.plan} />
          {row.original.is_sandbox ? <Badge variant="outline">Sandbox</Badge> : null}
          {row.original.is_internal ? <Badge variant="outline">Team</Badge> : null}
          {row.original.store === 'razorpay' ? <Badge variant="secondary">Razorpay</Badge> : null}
          {row.original.last_event === 'BILLING_ISSUE' ||
          row.original.last_event === 'RAZORPAY_HALTED' ? (
            <Badge variant="destructive">Billing issue</Badge>
          ) : null}
        </span>
      ),
    },
    {
      id: 'billing',
      header: 'Billing',
      cell: ({ row }) => <BillingCell productId={row.original.product_id} />,
      meta: { className: 'whitespace-nowrap' },
    },
    {
      id: 'product',
      header: 'Product',
      cell: ({ row }) => (
        <span className="grid">
          <span className="font-mono text-xs">{row.original.product_id ?? '—'}</span>
          {row.original.period_type ? <SubLine>{row.original.period_type}</SubLine> : null}
        </span>
      ),
    },
    {
      id: 'ends',
      header: 'Ends',
      cell: ({ row: { original: row } }) =>
        row.plan === 'lapsed' ? (
          row.lapsed_at ? (
            <span title={formatDate(row.lapsed_at, timeZone)}>
              lapsed {endsLabel(row.lapsed_at, now)}
            </span>
          ) : (
            <span className="text-muted-foreground">—</span>
          )
        ) : row.expires_at ? (
          <span className="grid">
            {formatDate(row.expires_at, timeZone)}
            <SubLine>{endsLabel(row.expires_at, now)}</SubLine>
          </span>
        ) : (
          <span className="text-muted-foreground">No expiry</span>
        ),
      meta: { className: 'whitespace-nowrap' },
    },
    {
      id: 'renew',
      header: 'Auto-renew',
      cell: ({ row }) =>
        row.original.will_renew ? 'On' : <span className="text-muted-foreground">Off</span>,
    },
    {
      id: 'event',
      header: 'Last store event',
      cell: ({ row }) =>
        row.original.last_event ? (
          <span className="grid">
            {rcEventLabel(row.original.last_event)}
            <SubLine>
              <Time iso={row.original.last_event_at} timeZone={timeZone} now={now} />
            </SubLine>
          </span>
        ) : (
          <span className="text-muted-foreground">—</span>
        ),
      meta: { className: 'whitespace-nowrap' },
    },
  ];
}
