'use client';

import { useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { Info, TriangleAlert } from 'lucide-react';
import Link from 'next/link';

import { ColumnChart } from '@/components/admin/charts';
import { UserCell } from '@/components/admin/display';
import { EmptyState } from '@/components/admin/empty-state';
import { RangeTabs } from '@/components/admin/filters';
import { ListRow, ListRows, SubLine } from '@/components/admin/list-rows';
import { PageBody, PageHeader } from '@/components/admin/page-header';
import { QueryError } from '@/components/admin/query-error';
import { SectionCard } from '@/components/admin/section-card';
import { StatCard } from '@/components/admin/stat-card';
import { DataTable } from '@/components/data-table/data-table';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Skeleton } from '@/components/ui/skeleton';
import { unlessDefault, useListParams } from '@/hooks/use-list-params';
import { artifactLabel, formatUsd } from '@/lib/ai-usage';
import {
  COST_RANGE_DAYS,
  COST_RANGE_LABELS,
  COST_RANGES,
  formatAudioLength,
  formatBytes,
  formatChars,
  parseCostParams,
  providerLabel,
  type CostRange,
} from '@/lib/costs';
import { formatNumber, formatPercent } from '@/lib/format';
import type { CostsResult, VoiceBreakdownRow } from '@/lib/queries';
import { costsQuery } from '@/queries/costs';

const KEYS = ['range'] as const;
const num = { className: 'text-right tabular-nums' };

function lastDays(count: number): string[] {
  const today = new Date();
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(
      Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - (count - 1 - i)),
    );
    return d.toISOString().slice(0, 10);
  });
}

function dayLabel(day: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
  }).format(new Date(`${day}T12:00:00Z`));
}

function breakdownColumns(
  label: string,
  name: (key: string) => string,
): ColumnDef<VoiceBreakdownRow>[] {
  return [
    { id: 'key', header: label, cell: ({ row }) => name(row.original.key) },
    {
      id: 'calls',
      header: 'Calls',
      cell: ({ row }) => formatNumber(row.original.calls),
      meta: num,
    },
    {
      id: 'chars',
      header: 'Characters',
      cell: ({ row }) => formatChars(row.original.characters),
      meta: num,
    },
    {
      id: 'credits',
      header: 'Credits',
      cell: ({ row }) => (row.original.credits > 0 ? formatNumber(row.original.credits) : '—'),
      meta: num,
    },
    {
      id: 'cost',
      header: 'Cost',
      cell: ({ row }) => (
        <span className="grid">
          {formatUsd(row.original.cost_usd)}
          {row.original.unpriced_calls > 0 ? (
            <SubLine>+ {formatNumber(row.original.unpriced_calls)} not priced</SubLine>
          ) : null}
        </span>
      ),
      meta: num,
    },
    {
      id: 'failed',
      header: 'Failed',
      cell: ({ row }) => (row.original.failed > 0 ? formatNumber(row.original.failed) : '—'),
      meta: num,
    },
  ];
}

const KIND_COLUMNS = breakdownColumns('Kind', (key) =>
  key === 'voice_repair' ? 'Voice repair (silent audio re-voiced)' : artifactLabel(key),
);
const PROVIDER_COLUMNS = breakdownColumns('Provider', providerLabel);
const VOICE_COLUMNS = breakdownColumns('Voice', (key) =>
  key === 'own'
    ? 'Her own voice'
    : key === 'unknown'
      ? 'Not recorded'
      : key[0]!.toUpperCase() + key.slice(1),
);

export function CostsView() {
  const { params, update } = useListParams(KEYS, parseCostParams);
  const query = useQuery(costsQuery(params));

  return (
    <PageBody>
      <PageHeader
        title="Voice & storage"
        description={
          <>
            What voicing moments costs and how much audio is stored. AI writing cost is on the{' '}
            <Link href="/ai-usage" className="underline underline-offset-4">
              AI usage
            </Link>{' '}
            page. Voice cost is worked out by the backend at the time of each call.
          </>
        }
      />
      <RangeTabs
        label="Range"
        value={params.range}
        options={COST_RANGES.map((range) => ({ value: range, label: COST_RANGE_LABELS[range] }))}
        onChange={(range) => update({ range: unlessDefault(range, '30d') })}
      />
      {query.data ? (
        <Costs data={query.data} range={params.range} />
      ) : query.isError ? (
        <QueryError error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        <Skeleton className="h-96" />
      )}
    </PageBody>
  );
}

function Costs({ data, range }: { data: CostsResult; range: CostRange }) {
  const { voice, storage } = data;
  const label = COST_RANGE_LABELS[range];
  const days = lastDays(COST_RANGE_DAYS[range]);
  const byDay = new Map((voice?.daily ?? []).map((d) => [d.day, d]));
  const okCalls = voice ? voice.totals.calls - voice.totals.failed : 0;

  return (
    <>
      {voice === null ? (
        <Alert>
          <TriangleAlert />
          <AlertTitle>Voice usage tracking isn&apos;t set up on this database yet.</AlertTitle>
          <AlertDescription>
            <p>
              Apply migration <code>20261130000000_voice_usage</code> and deploy the backend that
              writes to it. This section fills in from the next voice call.
            </p>
          </AlertDescription>
        </Alert>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            <StatCard
              label="Voice cost"
              value={formatUsd(voice.totals.cost_usd)}
              hint={
                voice.totals.unpriced_calls > 0
                  ? `+ ${formatNumber(voice.totals.unpriced_calls)} calls not priced`
                  : label
              }
            />
            <StatCard
              label="Per voiced moment"
              value={okCalls > 0 ? formatUsd(voice.totals.cost_usd / okCalls) : '—'}
              hint={`${formatNumber(okCalls)} voiced`}
            />
            <StatCard
              label="Characters voiced"
              value={formatChars(voice.totals.characters)}
              hint={`${formatAudioLength(voice.totals.audio_ms)} of audio`}
            />
            <StatCard
              label="Failed"
              value={formatPercent(voice.totals.failed, voice.totals.calls)}
              hint={`${formatNumber(voice.totals.failed)} of ${formatNumber(voice.totals.calls)} calls`}
            />
          </div>

          {voice.totals.unpriced_calls > 0 ? (
            <Alert>
              <Info />
              <AlertTitle>Some voice calls aren&apos;t priced.</AlertTitle>
              <AlertDescription>
                <p>
                  ElevenLabs bills by plan, so its price is a backend setting: set{' '}
                  <code>ELEVENLABS_USD_PER_1K_CHARS</code> (USD per 1,000 characters on your plan)
                  on the backend. Calls made before it was set stay unpriced.
                </p>
              </AlertDescription>
            </Alert>
          ) : null}

          <SectionCard
            title="Voice cost per day"
            description={`${label} (UTC) · the line is thousands of characters`}
          >
            <ColumnChart
              caption={`Voice cost per day, ${label.toLowerCase()}`}
              valueLabel="Cents"
              secondaryLabel="k characters"
              data={days.map((day, i) => {
                const d = byDay.get(day);
                return {
                  key: day,
                  label:
                    i % Math.max(1, Math.ceil(days.length / 6)) === 0 || i === days.length - 1
                      ? dayLabel(day)
                      : '',
                  title: `${dayLabel(day)} · ${formatUsd(d?.cost_usd ?? 0)} · ${formatChars(d?.characters ?? 0)} characters`,
                  value: Math.round((d?.cost_usd ?? 0) * 100),
                  secondary: Math.round((d?.characters ?? 0) / 1000),
                  highlight: i === days.length - 1,
                };
              })}
            />
          </SectionCard>

          <div className="grid items-start gap-4 lg:grid-cols-2">
            <SectionCard title="By kind" description={label} flush>
              {voice.byArtifact.length === 0 ? (
                <div className="px-6 pb-6">
                  <EmptyState title="Nothing voiced in this range" />
                </div>
              ) : (
                <DataTable
                  plain
                  columns={KIND_COLUMNS}
                  data={voice.byArtifact}
                  getRowId={(r) => r.key}
                  caption="Voice by kind"
                />
              )}
            </SectionCard>
            <SectionCard
              title="By provider"
              description="Who actually voiced it: OpenAI here usually means ElevenLabs failed and the backend fell back"
              flush
            >
              {voice.byProvider.length === 0 ? (
                <div className="px-6 pb-6">
                  <EmptyState title="Nothing voiced in this range" />
                </div>
              ) : (
                <DataTable
                  plain
                  columns={PROVIDER_COLUMNS}
                  data={voice.byProvider}
                  getRowId={(r) => r.key}
                  caption="Voice by provider"
                />
              )}
            </SectionCard>
          </div>
          <SectionCard
            title="By voice"
            description="Which voice spoke, so a costly or failing voice stands out"
            flush
          >
            {voice.byVoice.length === 0 ? (
              <div className="px-6 pb-6">
                <EmptyState title="Nothing voiced in this range" />
              </div>
            ) : (
              <DataTable
                plain
                columns={VOICE_COLUMNS}
                data={voice.byVoice}
                getRowId={(r) => r.key}
                caption="Voice by voice"
              />
            )}
          </SectionCard>
        </>
      )}

      <SectionCard
        title="Audio storage"
        description="The audio bucket: every moment's voice file and its music mix"
      >
        {storage === null ? (
          <EmptyState title="Storage can't be read by this database role">
            Grant the admin role <code>select</code> on <code>storage.objects</code> to see sizes.
          </EmptyState>
        ) : (
          <div className="grid gap-3 sm:grid-cols-3">
            <StatCard
              label="Stored now"
              value={formatBytes(storage.totals.bytes)}
              hint={`${formatNumber(storage.totals.files)} files, ${formatNumber(storage.totals.users)} people`}
            />
            <StatCard
              label="Added"
              value={formatBytes(storage.totals.added_bytes)}
              hint={`${formatNumber(storage.totals.added_files)} files · ${label}`}
            />
            <StatCard
              label="Per file"
              value={
                storage.totals.files > 0
                  ? formatBytes(storage.totals.bytes / storage.totals.files)
                  : '—'
              }
              hint="average"
            />
          </div>
        )}
      </SectionCard>

      {storage && storage.topUsers.length > 0 ? (
        <SectionCard
          title="Most audio stored"
          description="Top 10 people by stored audio, all time"
          flush
        >
          <ListRows>
            {storage.topUsers.map((row) => (
              <ListRow
                key={row.user_id}
                meta={`${formatBytes(row.bytes)} · ${formatNumber(row.files)} files`}
              >
                {row.email || row.name ? (
                  <UserCell id={row.user_id} name={row.name} email={row.email} />
                ) : (
                  <span className="font-mono text-xs text-muted-foreground">
                    {row.user_id.slice(0, 8)} (account deleted)
                  </span>
                )}
              </ListRow>
            ))}
          </ListRows>
        </SectionCard>
      ) : null}
    </>
  );
}
