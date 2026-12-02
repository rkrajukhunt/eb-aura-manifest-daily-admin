'use client';

import type { ColumnDef } from '@tanstack/react-table';
import { Lightbulb } from 'lucide-react';
import { useState } from 'react';

import { SectionCard } from '@/components/admin/section-card';
import { StatCard, StatGrid } from '@/components/admin/stat-card';
import { DataTable } from '@/components/data-table/data-table';
import { Button } from '@/components/ui/button';
import {
  MAX_SUGGESTED_DISCOUNT,
  offerIdeas,
  PLANS,
  suggestForPlan,
  TARGET_MARGIN,
  trialPayback,
  whatIf,
  type PlanSuggestion,
  type UserCostStats,
} from '@/lib/pricing';
import { formatMoney, formatShare, STORE_FEE } from '@/lib/profit';
import { cn } from '@/lib/utils';

const num = { className: 'text-right tabular-nums whitespace-nowrap' };

/** Like formatShare, but a small share keeps its decimals: 0.25%, not 0%. */
function fineShare(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return '—';
  const pct = value * 100;
  return pct >= 10 ? `${Math.round(pct)}%` : `${pct.toPrecision(2)}%`;
}

const COLUMNS: ColumnDef<PlanSuggestion>[] = [
  {
    id: 'plan',
    header: 'Plan',
    cell: ({ row }) => (
      <div>
        <div className="font-medium">{row.original.plan.label}</div>
        <div className="text-xs text-muted-foreground">
          {formatMoney(row.original.plan.price)} · {row.original.plan.trialDays}-day trial
        </div>
      </div>
    ),
  },
  {
    id: 'net',
    header: 'After store fee',
    meta: num,
    cell: ({ row }) => formatMoney(row.original.net),
  },
  {
    id: 'cost',
    header: 'AI cost per period',
    meta: num,
    cell: ({ row }) => (
      <div>
        <div>{formatMoney(row.original.typicalCost)}</div>
        <div className="text-xs text-muted-foreground">
          heavy {formatMoney(row.original.heavyCost)}
        </div>
      </div>
    ),
  },
  {
    id: 'margin',
    header: 'Margin now',
    meta: num,
    cell: ({ row }) => (
      <div>
        <div>{formatShare(row.original.marginTypical)}</div>
        <div className="text-xs text-muted-foreground">
          heavy {formatShare(row.original.marginHeavy)}
        </div>
      </div>
    ),
  },
  {
    id: 'breakEven',
    header: 'Lowest price',
    meta: num,
    cell: ({ row }) => (
      <span title="Below this, a heavy user costs more in AI than they pay after store fees">
        {formatMoney(row.original.breakEvenPrice)}
      </span>
    ),
  },
  {
    id: 'offer',
    header: 'Suggested offer',
    meta: num,
    cell: ({ row }) =>
      row.original.suggestedDiscount > 0 ? (
        <div>
          <div className="font-medium text-emerald-700 dark:text-emerald-400">
            {formatMoney(row.original.offerPrice)}
          </div>
          <div className="text-xs text-muted-foreground">
            {formatShare(row.original.suggestedDiscount)} off
          </div>
        </div>
      ) : (
        <span className="text-muted-foreground">No discount</span>
      ),
  },
];

export function OfferSuggestions({ stats }: { stats: UserCostStats }) {
  const suggestions = PLANS.map((p) => suggestForPlan(p, stats));
  const ideas = offerIdeas(suggestions, stats);
  const annual = PLANS.find((p) => p.key === 'annual')!;
  const trial3 = trialPayback(annual, 3, stats);
  const trial7 = trialPayback(annual, 7, stats);
  const noData = stats.users === 0;

  return (
    <>
      <SectionCard
        flush
        title="Offer suggestions"
        description={`From what users really cost over the last 30 days. Every offer covers a heavy user (top 10%) and keeps ${formatShare(TARGET_MARGIN)}+ margin on a typical one; never more than ${formatShare(MAX_SUGGESTED_DISCOUNT)} off.`}
      >
        {noData ? (
          <p className="px-6 pb-6 text-sm text-muted-foreground">
            No AI cost recorded in the last 30 days yet, so there&apos;s nothing to base offers on.
          </p>
        ) : (
          <>
            <DataTable
              plain
              columns={COLUMNS}
              data={suggestions}
              getRowId={(r) => r.plan.key}
              caption="Offer suggestions per plan"
            />
            <ul className="space-y-2 px-6 py-4 text-sm">
              {ideas.map((idea) => (
                <li key={idea} className="flex items-start gap-2">
                  <Lightbulb
                    className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400"
                    aria-hidden
                  />
                  <span>{idea}</span>
                </li>
              ))}
            </ul>
          </>
        )}
      </SectionCard>

      {noData ? null : (
        <div className="grid gap-4 lg:grid-cols-2">
          <WhatIf stats={stats} />
          <SectionCard
            title="What a user costs"
            description={`AI cost per user over 30 days, ${stats.users} users with any usage`}
          >
            <StatGrid>
              <StatCard label="Typical (average)" value={formatMoney(stats.avg)} />
              <StatCard label="Median" value={formatMoney(stats.p50)} />
              <StatCard label="Heavy (top 10%)" value={formatMoney(stats.p90)} />
              <StatCard label="Most expensive" value={formatMoney(stats.max)} />
            </StatGrid>
            <p className="mt-4 text-sm text-muted-foreground">
              A free trial costs about {formatMoney(trial3.cost)} for 3 days or{' '}
              {formatMoney(trial7.cost)} for 7. Annual pays that back if{' '}
              {fineShare(trial7.breakEvenConversion)} of 7-day trials convert (
              {fineShare(trial3.breakEvenConversion)} for 3 days). Days counted from signup, only
              users at least that old.
            </p>
          </SectionCard>
        </div>
      )}
    </>
  );
}

function WhatIf({ stats }: { stats: UserCostStats }) {
  const [planKey, setPlanKey] = useState<(typeof PLANS)[number]['key']>('annual');
  const [discount, setDiscount] = useState(30);
  const plan = PLANS.find((p) => p.key === planKey)!;
  const w = whatIf(plan, discount / 100, stats);
  const loss = w.profitHeavy < 0;
  const thin = !loss && (w.marginTypical ?? 0) < TARGET_MARGIN;

  return (
    <SectionCard title="Try an offer" description="Pick a plan and a discount to see what's left">
      <div className="flex flex-wrap gap-2">
        {PLANS.map((p) => (
          <Button
            key={p.key}
            size="sm"
            variant={p.key === planKey ? 'default' : 'outline'}
            onClick={() => setPlanKey(p.key)}
            aria-pressed={p.key === planKey}
          >
            {p.label} · {formatMoney(p.price)}
          </Button>
        ))}
      </div>
      <label className="mt-4 block text-sm">
        <span className="flex justify-between">
          <span>Discount</span>
          <span className="tabular-nums font-medium">{discount}% off</span>
        </span>
        <input
          type="range"
          min={0}
          max={90}
          step={5}
          value={discount}
          onChange={(e) => setDiscount(Number(e.target.value))}
          className="mt-2 w-full accent-primary"
        />
      </label>
      <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-2 text-sm">
        <dt className="text-muted-foreground">Offer price</dt>
        <dd className="text-right tabular-nums font-medium">{formatMoney(w.price)}</dd>
        <dt className="text-muted-foreground">After store fee ({formatShare(STORE_FEE)})</dt>
        <dd className="text-right tabular-nums">{formatMoney(w.net)}</dd>
        <dt className="text-muted-foreground">Profit, typical user</dt>
        <dd className="text-right tabular-nums">
          {formatMoney(w.profitTypical)} · {formatShare(w.marginTypical)}
        </dd>
        <dt className="text-muted-foreground">Profit, heavy user</dt>
        <dd className={cn('text-right tabular-nums', loss && 'text-destructive')}>
          {formatMoney(w.profitHeavy)} · {formatShare(w.marginHeavy)}
        </dd>
      </dl>
      <p
        className={cn(
          'mt-4 rounded-md px-3 py-2 text-sm',
          loss
            ? 'bg-destructive/10 text-destructive'
            : thin
              ? 'bg-amber-500/10 text-amber-800 dark:text-amber-300'
              : 'bg-emerald-500/10 text-emerald-800 dark:text-emerald-300',
        )}
      >
        {loss
          ? 'Loses money on heavy users. Lower the discount.'
          : thin
            ? `Safe, but under the ${formatShare(TARGET_MARGIN)} margin target on a typical user.`
            : 'Safe: covers heavy users and keeps a healthy margin.'}
      </p>
    </SectionCard>
  );
}
