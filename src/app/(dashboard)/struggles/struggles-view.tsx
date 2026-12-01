'use client';

import { useQuery } from '@tanstack/react-query';
import { CartesianGrid, Line, LineChart, XAxis, YAxis } from 'recharts';

import { BarList } from '@/components/admin/charts';
import { EmptyState } from '@/components/admin/empty-state';
import { RangeTabs } from '@/components/admin/filters';
import { PageBody, PageHeader } from '@/components/admin/page-header';
import { QueryError } from '@/components/admin/query-error';
import { SectionCard } from '@/components/admin/section-card';
import { StatCard } from '@/components/admin/stat-card';
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from '@/components/ui/chart';
import { Skeleton } from '@/components/ui/skeleton';
import { unlessDefault, useListParams } from '@/hooks/use-list-params';
import { formatNumber, formatPercent } from '@/lib/format';
import type { StrugglesResult } from '@/lib/queries';
import {
  buildMatrix,
  feelingLabel,
  feelingsInOrder,
  HARD_FEELINGS,
  LOW_FEELINGS,
  parseStruggleParams,
  ranked,
  STRUGGLE_RANGE_LABELS,
  STRUGGLE_RANGES,
  sumUsers,
  TREND_WEEKS,
  weeklyTrend,
  type Matrix,
  type RankedAnswer,
  type TrendPoint,
} from '@/lib/struggles';
import { strugglesQuery } from '@/queries/struggles';

const KEYS = ['range'] as const;

export function StrugglesView() {
  const { params, update } = useListParams(KEYS, parseStruggleParams);
  const query = useQuery(strugglesQuery(params));

  return (
    <PageBody>
      <PageHeader
        title="User struggles"
        description="The most common problems people bring to Aura, from their onboarding answers: what gets in the way, how they've been feeling, and what they most want to change. Counts of people only; test accounts are left out."
      />
      <RangeTabs
        label="Range"
        value={params.range}
        options={STRUGGLE_RANGES.map((range) => ({
          value: range,
          label: STRUGGLE_RANGE_LABELS[range],
        }))}
        onChange={(range) => update({ range: unlessDefault(range, 'all') })}
      />
      {query.data ? (
        <Struggles data={query.data} label={STRUGGLE_RANGE_LABELS[params.range]} />
      ) : query.isError ? (
        <QueryError error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        <Skeleton className="h-96" />
      )}
    </PageBody>
  );
}

function Struggles({ data, label }: { data: StrugglesResult; label: string }) {
  const obstacles = ranked(data.counts, 'obstacle');
  const feelings = feelingsInOrder(data.counts);
  const goals = ranked(data.counts, 'goal');
  const matrix = buildMatrix(data.matrix);
  const trend = weeklyTrend(data.weeks, new Date(data.generatedAt));
  const hard = sumUsers(feelings, HARD_FEELINGS);
  const top = obstacles[0];
  const topGoal = goals[0];

  if (data.respondents === 0) {
    return <EmptyState title="Nobody in this range has answered the onboarding questions yet" />;
  }

  return (
    <>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <StatCard
          label="Top obstacle"
          value={top?.value ?? '—'}
          hint={
            top
              ? `${formatNumber(top.users)} of ${formatNumber(data.answered.obstacle)} people (${formatPercent(top.users, data.answered.obstacle)})`
              : 'No answers yet'
          }
        />
        <StatCard
          label="Up and down or worse"
          value={formatPercent(hard, data.answered.feeling)}
          hint={`${formatNumber(hard)} of ${formatNumber(data.answered.feeling)} said up and down, low or really struggling`}
        />
        <StatCard
          label="Top main goal"
          value={topGoal?.value ?? '—'}
          hint={
            topGoal
              ? `${formatNumber(topGoal.users)} of ${formatNumber(data.answered.goal)} people`
              : 'No answers yet'
          }
        />
        <StatCard
          label="People counted"
          value={formatNumber(data.respondents)}
          hint="answered at least one of these questions"
        />
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <SectionCard
          title="What gets in the way"
          description={`“What usually gets in the way?” People can pick more than one. ${label}.`}
        >
          <AnswerBars rows={obstacles} total={data.answered.obstacle} />
        </SectionCard>
        <SectionCard
          title="What they most want to fix"
          description={`Their main goal: “Which one matters most right now?”, or their first goal when that wasn't asked. ${label}.`}
        >
          <AnswerBars rows={goals} total={data.answered.goal} />
        </SectionCard>
      </div>

      <SectionCard
        title="How users feel"
        description={`“How’s the last week or two actually been?” ${label}.`}
      >
        <FeelingBar rows={feelings} total={data.answered.feeling} />
      </SectionCard>

      <SectionCard
        title="Problem by goal"
        description={`People with each obstacle, split by their main goal. Darker means more people. ${label}.`}
        flush
      >
        <Heatmap matrix={matrix} />
      </SectionCard>

      <SectionCard
        title="Feeling low, by signup week"
        description={`Share of new people each week who said Low or Really struggling, last ${TREND_WEEKS} weeks (weeks start Monday, UTC). ${label}.`}
      >
        <TrendChart points={trend} />
      </SectionCard>
    </>
  );
}

function AnswerBars({ rows, total }: { rows: RankedAnswer[]; total: number }) {
  if (rows.length === 0) return <EmptyState title="No answers in this range" />;
  return (
    <BarList
      unit={['person', 'people']}
      data={rows.map((r) => ({
        key: r.value,
        label: r.value,
        value: r.users,
        note: formatPercent(r.users, total),
      }))}
    />
  );
}

/** Good → struggling: calm to warm. */
const FEELING_COLORS: Record<string, string> = {
  good: 'var(--chart-2)',
  okay: 'var(--chart-3)',
  updown: 'var(--chart-4)',
  low: 'var(--chart-5)',
  struggling: 'var(--chart-1)',
};

function FeelingBar({ rows, total }: { rows: RankedAnswer[]; total: number }) {
  if (rows.length === 0 || total === 0) return <EmptyState title="No answers in this range" />;
  const sum = rows.reduce((s, r) => s + r.users, 0);
  return (
    <figure className="grid gap-3">
      <div aria-hidden className="flex h-8 w-full overflow-hidden rounded-md bg-muted">
        {rows.map((r) => (
          <div
            key={r.value}
            title={`${feelingLabel(r.value)}: ${formatNumber(r.users)} (${formatPercent(r.users, total)})`}
            style={{
              width: `${(r.users / sum) * 100}%`,
              background: FEELING_COLORS[r.value] ?? 'var(--muted-foreground)',
            }}
          />
        ))}
      </div>
      <ul className="flex flex-wrap gap-x-5 gap-y-1.5 text-sm">
        {rows.map((r) => (
          <li key={r.value} className="flex items-center gap-1.5">
            <span
              aria-hidden
              className="size-2.5 rounded-sm"
              style={{ background: FEELING_COLORS[r.value] ?? 'var(--muted-foreground)' }}
            />
            {feelingLabel(r.value)}
            <span className="tabular-nums text-muted-foreground">
              {formatNumber(r.users)} · {formatPercent(r.users, total)}
            </span>
          </li>
        ))}
      </ul>
    </figure>
  );
}

function Heatmap({ matrix }: { matrix: Matrix }) {
  if (matrix.rows.length === 0) {
    return (
      <div className="px-6 pb-6">
        <EmptyState title="No one in this range answered both questions" />
      </div>
    );
  }
  return (
    <div className="overflow-x-auto border-t">
      <table className="w-full text-sm">
        <caption className="sr-only">People by obstacle and main goal</caption>
        <thead>
          <tr>
            <th scope="col" className="px-4 py-2 text-left font-medium text-muted-foreground">
              Obstacle
            </th>
            {matrix.columns.map((goal) => (
              <th
                key={goal}
                scope="col"
                className="px-2 py-2 text-center text-xs font-medium text-muted-foreground"
              >
                {goal}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {matrix.rows.map((obstacle, i) => (
            <tr key={obstacle} className="border-t">
              <th scope="row" className="px-4 py-2 text-left font-normal whitespace-nowrap">
                {obstacle}
              </th>
              {matrix.columns.map((goal, j) => {
                const users = matrix.cells[i]![j]!;
                const strength = matrix.max > 0 ? users / matrix.max : 0;
                return (
                  <td key={goal} className="p-1">
                    <div
                      title={`${obstacle} × ${goal}: ${formatNumber(users)}`}
                      className="grid h-9 min-w-12 place-items-center rounded-md tabular-nums"
                      style={{
                        background:
                          users > 0
                            ? `color-mix(in oklab, var(--chart-1) ${Math.round(12 + strength * 78)}%, transparent)`
                            : undefined,
                        color: strength > 0.55 ? 'var(--primary-foreground)' : undefined,
                      }}
                    >
                      {users > 0 ? (
                        formatNumber(users)
                      ) : (
                        <span className="text-muted-foreground">·</span>
                      )}
                    </div>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const TREND_CONFIG: ChartConfig = {
  share: { label: `% ${LOW_FEELINGS.map(feelingLabel).join(' or ')}`, color: 'var(--chart-1)' },
};

function weekLabel(week: string): string {
  const d = new Date(`${week}T00:00:00Z`);
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
}

function TrendChart({ points }: { points: TrendPoint[] }) {
  if (points.every((p) => p.answered === 0)) {
    return <EmptyState title={`No sign-ups answered this in the last ${TREND_WEEKS} weeks`} />;
  }
  const rows = points.map((p) => ({ ...p, label: weekLabel(p.week) }));
  return (
    <figure>
      <ChartContainer config={TREND_CONFIG} className="aspect-auto h-56 w-full" aria-hidden>
        <LineChart data={rows} margin={{ left: 0, right: 12, top: 8 }}>
          <CartesianGrid vertical={false} />
          <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={6} />
          <YAxis
            width={40}
            tickLine={false}
            axisLine={false}
            domain={[0, 100]}
            tickFormatter={(v: number) => `${v}%`}
          />
          <ChartTooltip
            cursor={false}
            content={
              <ChartTooltipContent
                labelFormatter={(_label, payload) => {
                  const p = payload?.[0]?.payload as TrendPoint | undefined;
                  return p
                    ? `Week of ${weekLabel(p.week)}: ${formatNumber(p.low)} of ${formatNumber(p.answered)}`
                    : String(_label);
                }}
                valueFormatter={(v) => `${v}%`}
              />
            }
          />
          <Line
            dataKey="share"
            stroke="var(--color-share)"
            strokeWidth={2}
            connectNulls
            isAnimationActive={false}
            type="monotone"
          />
        </LineChart>
      </ChartContainer>
      <table className="sr-only">
        <caption>Share feeling low or really struggling, by signup week</caption>
        <thead>
          <tr>
            <th scope="col">Week of</th>
            <th scope="col">Answered</th>
            <th scope="col">Low or struggling</th>
          </tr>
        </thead>
        <tbody>
          {points.map((p) => (
            <tr key={p.week}>
              <td>{p.week}</td>
              <td>{p.answered}</td>
              <td>{p.low}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
