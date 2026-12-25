'use client';

import { useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { TriangleAlert, X } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';

import { StackedColumnChart, type StackSeries } from '@/components/admin/charts';
import { Time, UserCell } from '@/components/admin/display';
import { EmptyState } from '@/components/admin/empty-state';
import { FilterBar, FilterSelect, FilterSwitch } from '@/components/admin/filters';
import { PageBody, PageHeader } from '@/components/admin/page-header';
import { QueryError } from '@/components/admin/query-error';
import { SectionCard } from '@/components/admin/section-card';
import { StatCard } from '@/components/admin/stat-card';
import { DataTable } from '@/components/data-table/data-table';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { unlessDefault, useListParams } from '@/hooks/use-list-params';
import {
  AI_RANGE_LABELS,
  AI_RANGES,
  artifactLabel,
  daysBetween,
  formatTokens,
  formatUsd,
  parseAiUsageParams,
  perUser,
  seriesLabel,
  seriesSlot,
  stackCostByArtifact,
  stackTokens,
  TOKEN_SERIES,
  type AiUsageParams,
} from '@/lib/ai-usage';
import { formatDateTime, formatDuration, formatNumber, formatPercent } from '@/lib/format';
import type { AiBreakdownRow, AiUsageResult, TtsBreakdownRow, TtsUsageResult } from '@/lib/queries';
import { aiUsageQuery } from '@/queries/ai-usage';

const KEYS = ['range', 'from', 'to', 'artifact', 'model', 'internal'] as const;
const num = { className: 'text-right tabular-nums' };
const nowrapNum = { className: 'text-right tabular-nums whitespace-nowrap' };

type AiUsage = Extract<AiUsageResult, { available: true }>;
type TtsUsage = Extract<TtsUsageResult, { available: true }>;
type Failure = AiUsage['recentFailures'][number];
type TopUser = AiUsage['topUsers'][number];
type TtsError = TtsUsage['recentErrors'][number];

function dayTick(day: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
  }).format(new Date(`${day}T12:00:00Z`));
}

function dayTitle(day: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).format(new Date(`${day}T12:00:00Z`));
}

/** Roughly six ticks whatever the range length, last day always labelled. */
function tickEvery(n: number): number {
  return Math.max(1, Math.ceil(n / 6));
}

export function AiUsageView() {
  const { params, raw, update } = useListParams(KEYS, parseAiUsageParams);
  const query = useQuery(aiUsageQuery(params));
  const llm = query.data?.llm;
  const filtered = Object.values(raw).some(Boolean);

  const rangeText =
    params.from === params.to
      ? `${dayTitle(params.from)} (UTC)`
      : `${dayTitle(params.from)} – ${dayTitle(params.to)} (UTC)`;
  const setDay = (key: 'from' | 'to', value: string) =>
    update({
      range: 'custom',
      from: params.from,
      to: params.to,
      [key]: value || null,
    });

  return (
    <PageBody>
      <PageHeader
        title="AI usage"
        description={`LLM calls, tokens and cost · ${rangeText}${
          params.artifact !== 'all' || params.model !== 'all' ? ' · filtered' : ''
        }`}
      />
      <FilterBar>
        <FilterSelect
          label="Range"
          value={params.range}
          options={AI_RANGES.map((r) => ({ value: r, label: AI_RANGE_LABELS[r] }))}
          onChange={(range) =>
            range === 'custom'
              ? update({ range, from: params.from, to: params.to })
              : update({ range: unlessDefault(range, '7d'), from: null, to: null })
          }
        />
        <Input
          type="date"
          aria-label="From (UTC day)"
          value={params.from}
          max={params.to}
          onChange={(e) => setDay('from', e.target.value)}
          className="h-8 w-40"
        />
        <span className="text-sm text-muted-foreground">to</span>
        <Input
          type="date"
          aria-label="To (UTC day)"
          value={params.to}
          min={params.from}
          onChange={(e) => setDay('to', e.target.value)}
          className="h-8 w-40"
        />
        {llm?.available ? (
          <>
            <FilterSelect
              label="Artifact"
              value={params.artifact}
              options={[
                { value: 'all', label: 'All artifacts' },
                ...llm.options.artifacts.map((a) => ({ value: a, label: artifactLabel(a) })),
              ]}
              onChange={(artifact) => update({ artifact: unlessDefault(artifact, 'all') })}
            />
            <FilterSelect
              label="Model"
              value={params.model}
              options={[
                { value: 'all', label: 'All models' },
                ...llm.options.models.map((m) => ({ value: m, label: m })),
              ]}
              onChange={(model) => update({ model: unlessDefault(model, 'all') })}
            />
          </>
        ) : null}
        <FilterSwitch
          id="ai-internal"
          label="Include test accounts"
          checked={params.includeInternal}
          onChange={(on) => update({ internal: on ? '1' : null })}
        />
        {filtered ? (
          <Button
            variant="ghost"
            size="sm"
            onClick={() =>
              update(Object.fromEntries(KEYS.map((k) => [k, null])) as Record<string, null>)
            }
          >
            <X />
            Reset
          </Button>
        ) : null}
      </FilterBar>

      {query.data ? (
        query.data.llm.available ? (
          <Usage
            llm={query.data.llm}
            tts={query.data.tts}
            params={params}
            dimmed={query.isPlaceholderData}
          />
        ) : (
          <Alert>
            <TriangleAlert />
            <AlertTitle>LLM usage tracking isn&apos;t set up yet on this database.</AlertTitle>
            <AlertDescription>
              <p>
                Apply migration <code>20261126010000_llm_usage</code> (ticket #32) and deploy the
                backend that writes to it. This page fills in from the next LLM call.
              </p>
            </AlertDescription>
          </Alert>
        )
      ) : query.isError ? (
        <QueryError error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        <div className="grid gap-4">
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            {Array.from({ length: 8 }, (_, i) => (
              <Skeleton key={i} className="h-28" />
            ))}
          </div>
          <Skeleton className="h-72" />
        </div>
      )}
    </PageBody>
  );
}

function Usage({
  llm: data,
  tts,
  params,
  dimmed,
}: {
  llm: AiUsage;
  tts: TtsUsageResult;
  params: AiUsageParams;
  dimmed: boolean;
}) {
  const { totals } = data;
  const now = Date.parse(data.generatedAt);
  const days = daysBetween(params.from, params.to);
  const every = tickEvery(days.length);
  const costStack = stackCostByArtifact(data.dailyCost, days);
  const costSeries: StackSeries[] = costStack.keys.map((key) => ({
    key,
    label: seriesLabel(key),
    slot: seriesSlot(key),
  }));
  const tokenDays = stackTokens(data.dailyTokens, days);
  const tokenSeries: StackSeries[] = TOKEN_SERIES.map((s) => ({ ...s }));
  const column = (i: number, day: string) =>
    i % every === 0 || i === days.length - 1 ? dayTick(day) : '';
  const costPerActive = perUser(data.scopedCost, data.activeUsers);
  const empty = (title: string, body?: ReactNode) => (
    <div className="px-6 pb-6">
      <EmptyState title={title}>{body}</EmptyState>
    </div>
  );

  const failureColumns: ColumnDef<Failure>[] = [
    {
      id: 'when',
      header: 'When',
      cell: ({ row }) => (
        <span className="text-muted-foreground">
          <Time iso={row.original.at} timeZone="UTC" now={now} />
        </span>
      ),
      meta: { className: 'whitespace-nowrap' },
    },
    {
      id: 'artifact',
      header: 'Artifact',
      cell: ({ row: { original: f } }) =>
        f.user_id ? (
          <Link href={`/users/${f.user_id}`} className="hover:underline">
            {artifactLabel(f.artifact)}
          </Link>
        ) : (
          artifactLabel(f.artifact)
        ),
    },
    {
      id: 'model',
      header: 'Model',
      cell: ({ row }) => <span className="font-mono text-xs">{row.original.model}</span>,
    },
    {
      id: 'error',
      header: 'Error',
      cell: ({ row }) => (
        <Badge variant="destructive">{row.original.error_code ?? 'unknown'}</Badge>
      ),
    },
    {
      id: 'took',
      header: 'Took',
      cell: ({ row }) => formatDuration(row.original.latency_ms),
      meta: num,
    },
  ];

  const topUserColumns: ColumnDef<TopUser>[] = [
    {
      id: 'user',
      header: 'User',
      cell: ({ row: { original: u } }) => (
        <span className="flex items-center gap-1.5">
          <UserCell id={u.user_id} name={u.name} email={u.email} />
          {u.is_test ? <Badge variant="outline">test</Badge> : null}
        </span>
      ),
      meta: { className: 'min-w-48' },
    },
    {
      id: 'calls',
      header: 'Calls',
      cell: ({ row }) => formatNumber(row.original.calls),
      meta: num,
    },
    {
      id: 'tokens',
      header: 'Tokens',
      cell: ({ row }) => formatTokens(row.original.tokens),
      meta: num,
    },
    { id: 'cost', header: 'Cost', cell: ({ row }) => formatUsd(row.original.cost), meta: num },
  ];

  return (
    <div
      className={
        dimmed ? 'grid grid-cols-1 gap-6 opacity-60 transition-opacity' : 'grid grid-cols-1 gap-6'
      }
    >
      {data.unpriced.length > 0 ? (
        <Alert>
          <TriangleAlert />
          <AlertTitle>
            Some calls have no cost: their model isn&apos;t in the price table.
          </AlertTitle>
          <AlertDescription>
            <p>
              {data.unpriced.map((u) => `${u.model} (${formatNumber(u.calls)} calls)`).join(', ')}.
              Add the model to <code>apps/backend/src/providers/llm/llm-pricing.ts</code>. Totals
              below leave these calls out of cost.
            </p>
          </AlertDescription>
        </Alert>
      ) : null}

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <StatCard
          label="Total cost"
          value={formatUsd(totals.cost)}
          hint={`${formatUsd(perUser(totals.cost, totals.calls))} per call`}
        />
        <StatCard
          label="Calls"
          value={formatNumber(totals.calls)}
          hint={`${formatNumber(totals.failed)} failed · ${formatPercent(totals.failed, totals.calls)}`}
        />
        <StatCard
          label="Tokens"
          value={formatTokens(totals.total)}
          hint={`${formatTokens(totals.input)} in · ${formatTokens(totals.output)} out`}
        />
        <StatCard
          label="Cost per active user"
          value={formatUsd(costPerActive)}
          hint={`${formatNumber(data.activeUsers)} active ${data.activeUsers === 1 ? 'person' : 'people'}${params.includeInternal ? '' : ' · test accounts left out'}`}
        />
        <StatCard
          label="Failure rate"
          value={formatPercent(totals.failed, totals.calls)}
          hint={data.errorCodes[0] ? `Most common: ${data.errorCodes[0].code}` : 'No failures'}
        />
        <StatCard
          label="Average latency"
          value={formatDuration(totals.avgLatencyMs)}
          hint="All calls, failures included"
        />
        <StatCard
          label="Cached input"
          value={formatPercent(totals.cached, totals.input)}
          hint={`${formatTokens(totals.cached)} of ${formatTokens(totals.input)} input tokens`}
        />
        <StatCard
          label="Reasoning share"
          value={formatPercent(totals.reasoning, totals.output)}
          hint={`${formatTokens(totals.reasoning)} of ${formatTokens(totals.output)} output tokens`}
        />
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <SectionCard title="Cost per day" description="Stacked by artifact · UTC days">
          {totals.calls === 0 ? (
            <EmptyState title="No LLM calls in this range" />
          ) : (
            <StackedColumnChart
              caption="LLM cost per UTC day by artifact"
              format={formatUsd}
              series={costSeries}
              data={costStack.days.map((d, i) => ({
                key: d.day,
                label: column(i, d.day),
                title: dayTitle(d.day),
                segments: d.segments,
                total: d.total,
              }))}
            />
          )}
        </SectionCard>
        <SectionCard
          title="Tokens per day"
          description="Cached is part of input, reasoning is part of output · UTC days"
        >
          {totals.calls === 0 ? (
            <EmptyState title="No LLM calls in this range" />
          ) : (
            <StackedColumnChart
              caption="LLM tokens per UTC day by kind"
              format={formatTokens}
              series={tokenSeries}
              data={tokenDays.map((d, i) => ({
                key: d.day,
                label: column(i, d.day),
                title: dayTitle(d.day),
                segments: d.segments,
                total: d.total,
              }))}
            />
          )}
        </SectionCard>
      </div>

      <SectionCard
        title="By artifact"
        description="What each kind of generation costs · latency over successful calls"
        flush
      >
        {data.byArtifact.length === 0 ? (
          empty('No LLM calls in this range')
        ) : (
          <DataTable
            plain
            columns={breakdownColumns('Artifact', artifactLabel, false)}
            data={data.byArtifact}
            getRowId={(r) => r.key}
            caption="LLM usage by artifact"
          />
        )}
      </SectionCard>

      <SectionCard
        title="By model"
        description="Compare models after a switch (e.g. GPT-4.1 → GPT-6) · cache = cached ÷ input tokens"
        flush
      >
        {data.byModel.length === 0 ? (
          empty('No LLM calls in this range')
        ) : (
          <DataTable
            plain
            columns={breakdownColumns(
              'Model',
              (m) => (
                <span className="font-mono text-xs">{m}</span>
              ),
              true,
            )}
            data={data.byModel}
            getRowId={(r) => r.key}
            caption="LLM usage by model"
          />
        )}
      </SectionCard>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <SectionCard
          title="Failures"
          description={`${formatNumber(totals.failed)} failed calls in range · latest 25`}
          flush
        >
          {data.recentFailures.length === 0 ? (
            empty('No failed calls', 'Every LLM call in this range succeeded.')
          ) : (
            <>
              <div className="flex flex-wrap gap-1.5 px-6 pb-4">
                {data.errorCodes.map((e) => (
                  <Badge key={e.code} variant="destructive">
                    {e.code} · {formatNumber(e.calls)}
                  </Badge>
                ))}
              </div>
              <DataTable
                plain
                columns={failureColumns}
                data={data.recentFailures}
                getRowId={(f) => f.id}
                caption="Recent failed LLM calls"
              />
            </>
          )}
        </SectionCard>

        <SectionCard
          title="Top users by cost"
          description={
            params.includeInternal
              ? 'Test accounts included'
              : 'Customers only · test accounts left out'
          }
          flush
        >
          {data.topUsers.length === 0 ? (
            empty('No per-user calls in this range')
          ) : (
            <DataTable
              plain
              columns={topUserColumns}
              data={data.topUsers}
              getRowId={(u) => u.user_id}
              caption="Top users by LLM cost"
            />
          )}
        </SectionCard>
      </div>

      <h2 className="pt-2 text-lg font-semibold tracking-tight">Voice (TTS)</h2>
      {!tts.available ? (
        <SectionCard title="Voice usage">
          <EmptyState title="Voice usage isn't available yet">
            Apply migration <code>20261130020000_voice_usage_voice_choice</code> and deploy the
            backend that writes to it.
          </EmptyState>
        </SectionCard>
      ) : (
        <Voice tts={tts} now={now} />
      )}

      <p className="text-xs text-muted-foreground">
        One row per LLM call, written by the backend (#32). Cost is the OpenAI list price at the
        time of the call, from <code>llm-pricing.ts</code>. Totals and charts use UTC days. No
        prompt, answer or anything a user wrote is stored. Updated{' '}
        {formatDateTime(data.generatedAt, 'UTC')} UTC.
      </p>
    </div>
  );
}

function Voice({ tts, now }: { tts: TtsUsage; now: number }) {
  const errorColumns: ColumnDef<TtsError>[] = [
    {
      id: 'when',
      header: 'When',
      cell: ({ row }) => (
        <span className="text-muted-foreground">
          <Time iso={row.original.at} timeZone="UTC" now={now} />
        </span>
      ),
      meta: { className: 'whitespace-nowrap' },
    },
    {
      id: 'voice',
      header: 'Voice',
      cell: ({ row }) => (
        <span className="font-mono text-xs">{row.original.voice_key ?? 'none'}</span>
      ),
    },
    {
      id: 'provider',
      header: 'Provider',
      cell: ({ row }) => (
        <span className="font-mono text-xs">
          {row.original.provider} / {row.original.model ?? '?'}
        </span>
      ),
    },
    {
      id: 'error',
      header: 'Error',
      cell: ({ row }) => (
        <Badge variant="destructive">{row.original.error_code ?? 'unknown'}</Badge>
      ),
    },
  ];
  return (
    <>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <StatCard
          label="Fell back to another voice"
          value={formatPercent(tts.totals.fallbacks, tts.totals.calls)}
          hint={`${formatNumber(tts.totals.fallbacks)} of ${formatNumber(tts.totals.calls)} calls: the first voice provider failed and another made the audio`}
        />
        <StatCard
          label="Voice calls"
          value={formatNumber(tts.totals.calls)}
          hint={`${formatNumber(tts.totals.errors)} errors`}
        />
        <StatCard
          label="Characters"
          value={formatNumber(tts.totals.characters)}
          hint={`${formatNumber(Math.round(tts.totals.credits))} ElevenLabs credits`}
        />
        <StatCard
          label="Median latency"
          value={formatDuration(tts.totals.p50Ms)}
          hint="Successful calls"
        />
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <SectionCard title="By voice" description="Voice key per call" flush>
          <TtsTable rows={tts.byVoice} label="Voice" />
        </SectionCard>
        <SectionCard title="By provider / model" flush>
          <TtsTable rows={tts.byProvider} label="Provider / model" />
        </SectionCard>
      </div>
      <SectionCard
        title="Voice errors"
        description={`${formatNumber(tts.totals.errors)} failed calls in range · latest 20`}
        flush
      >
        {tts.recentErrors.length === 0 ? (
          <div className="px-6 pb-6">
            <EmptyState title="No failed voice calls">
              Every voice call in this range succeeded.
            </EmptyState>
          </div>
        ) : (
          <DataTable
            plain
            columns={errorColumns}
            data={tts.recentErrors}
            getRowId={(e) => e.id}
            caption="Recent voice errors"
          />
        )}
      </SectionCard>
    </>
  );
}

function breakdownColumns(
  label: string,
  render: (key: string) => ReactNode,
  showCache: boolean,
): ColumnDef<AiBreakdownRow>[] {
  return [
    { id: 'key', header: label, cell: ({ row }) => render(row.original.key) },
    {
      id: 'calls',
      header: 'Calls',
      cell: ({ row }) => formatNumber(row.original.calls),
      meta: num,
    },
    {
      id: 'avg',
      header: 'Avg in / out',
      cell: ({ row: { original: r } }) =>
        `${formatNumber(Math.round(r.input / Math.max(1, r.calls)))} / ${formatNumber(Math.round(r.output / Math.max(1, r.calls)))}`,
      meta: nowrapNum,
    },
    ...(showCache
      ? [
          {
            id: 'cache',
            header: 'Cache',
            cell: ({ row }) => formatPercent(row.original.cached, row.original.input),
            meta: num,
          } satisfies ColumnDef<AiBreakdownRow>,
        ]
      : []),
    { id: 'cost', header: 'Cost', cell: ({ row }) => formatUsd(row.original.cost), meta: num },
    {
      id: 'per',
      header: 'Per call',
      cell: ({ row }) => formatUsd(perUser(row.original.cost, row.original.calls)),
      meta: num,
    },
    {
      id: 'failed',
      header: 'Failed',
      cell: ({ row }) => (
        <span className={row.original.failed > 0 ? 'text-destructive' : undefined}>
          {formatPercent(row.original.failed, row.original.calls)}
        </span>
      ),
      meta: num,
    },
    { id: 'p50', header: 'p50', cell: ({ row }) => formatDuration(row.original.p50Ms), meta: num },
    { id: 'p95', header: 'p95', cell: ({ row }) => formatDuration(row.original.p95Ms), meta: num },
  ];
}

function TtsTable({ rows, label }: { rows: TtsBreakdownRow[]; label: string }) {
  if (rows.length === 0) {
    return (
      <div className="px-6 pb-6">
        <EmptyState title="No voice calls in this range" />
      </div>
    );
  }
  const columns: ColumnDef<TtsBreakdownRow>[] = [
    {
      id: 'key',
      header: label,
      cell: ({ row }) => <span className="font-mono text-xs">{row.original.key}</span>,
    },
    {
      id: 'calls',
      header: 'Calls',
      cell: ({ row }) => formatNumber(row.original.calls),
      meta: num,
    },
    {
      id: 'chars',
      header: 'Characters',
      cell: ({ row }) => formatNumber(row.original.characters),
      meta: num,
    },
    {
      id: 'credits',
      header: 'Credits',
      cell: ({ row }) => formatNumber(Math.round(row.original.credits)),
      meta: num,
    },
    {
      id: 'errors',
      header: 'Errors',
      cell: ({ row }) => (
        <span className={row.original.errors > 0 ? 'text-destructive' : undefined}>
          {formatNumber(row.original.errors)}
        </span>
      ),
      meta: num,
    },
    {
      id: 'fallbacks',
      header: 'Fallbacks',
      cell: ({ row }) => formatNumber(row.original.fallbacks),
      meta: num,
    },
    { id: 'p50', header: 'p50', cell: ({ row }) => formatDuration(row.original.p50Ms), meta: num },
  ];
  return <DataTable plain columns={columns} data={rows} getRowId={(r) => r.key} caption={label} />;
}
