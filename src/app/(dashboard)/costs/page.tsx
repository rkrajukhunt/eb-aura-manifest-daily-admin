import type { Metadata } from 'next';
import Link from 'next/link';

import { ColumnChart } from '@/components/charts';
import { Card, EmptyState, PageHeader, StatCard, UserCell } from '@/components/ui';
import { artifactLabel, formatUsd } from '@/lib/ai-usage';
import { requireAdmin } from '@/lib/auth';
import {
  COST_RANGE_DAYS,
  COST_RANGE_LABELS,
  COST_RANGES,
  formatAudioLength,
  formatBytes,
  formatChars,
  parseCostParams,
  providerLabel,
  type RawParams,
} from '@/lib/costs';
import { formatNumber, formatPercent } from '@/lib/format';
import { getCosts, type VoiceBreakdownRow } from '@/lib/queries';

export const metadata: Metadata = { title: 'Voice & storage' };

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

function BreakdownTable({
  rows,
  label,
  name,
}: {
  rows: VoiceBreakdownRow[];
  label: string;
  name: (key: string) => string;
}) {
  return (
    <div className="table-wrap">
      <table className="table table-compact">
        <thead>
          <tr>
            <th scope="col">{label}</th>
            <th scope="col" className="num">
              Calls
            </th>
            <th scope="col" className="num">
              Characters
            </th>
            <th scope="col" className="num">
              Cost
            </th>
            <th scope="col" className="num">
              Failed
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key}>
              <td>{name(row.key)}</td>
              <td className="num">{formatNumber(row.calls)}</td>
              <td className="num">{formatChars(row.characters)}</td>
              <td className="num">
                {formatUsd(row.cost_usd)}
                {row.unpriced_calls > 0 ? (
                  <span className="muted small block">
                    + {formatNumber(row.unpriced_calls)} not priced
                  </span>
                ) : null}
              </td>
              <td className="num">{row.failed > 0 ? formatNumber(row.failed) : '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default async function CostsPage({ searchParams }: { searchParams: Promise<RawParams> }) {
  await requireAdmin();
  const params = parseCostParams(await searchParams);
  const data = await getCosts(params);
  const { voice, storage } = data;
  const label = COST_RANGE_LABELS[params.range];
  const days = lastDays(COST_RANGE_DAYS[params.range]);
  const byDay = new Map((voice?.daily ?? []).map((d) => [d.day, d]));
  const okCalls = voice ? voice.totals.calls - voice.totals.failed : 0;

  return (
    <>
      <PageHeader
        title="Voice & storage"
        subtitle={
          <>
            What voicing moments costs and how much audio is stored. AI writing cost is on the{' '}
            <Link href="/ai-usage" className="link">
              AI usage
            </Link>{' '}
            page. Voice cost is worked out by the backend at the time of each call.
          </>
        }
      />

      <nav className="chips" aria-label="Range">
        {COST_RANGES.map((range) => (
          <Link
            key={range}
            href={range === '30d' ? '/costs' : `/costs?range=${range}`}
            className={`chip${params.range === range ? ' chip-active' : ''}`}
            aria-current={params.range === range ? 'true' : undefined}
          >
            {COST_RANGE_LABELS[range]}
          </Link>
        ))}
      </nav>

      {voice === null ? (
        <div className="notice notice-warn" role="status">
          <strong>Voice usage tracking isn&apos;t set up on this database yet.</strong>
          <p>
            Apply migration <code>20261130000000_voice_usage</code> and deploy the backend that
            writes to it. This section fills in from the next voice call.
          </p>
        </div>
      ) : (
        <>
          <div className="stats">
            <StatCard
              label="Voice cost"
              value={formatUsd(voice.totals.cost_usd)}
              hint={
                voice.totals.unpriced_calls > 0
                  ? `+ ${formatNumber(voice.totals.unpriced_calls)} calls not priced`
                  : label
              }
              tone="ember"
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
              tone={voice.totals.failed > 0 ? 'gold' : 'default'}
            />
          </div>

          {voice.totals.unpriced_calls > 0 ? (
            <div className="notice" role="status">
              <strong>Some voice calls aren&apos;t priced.</strong>
              <p>
                ElevenLabs bills by plan, so its price is a backend setting: set{' '}
                <code>ELEVENLABS_USD_PER_1K_CHARS</code> (USD per 1,000 characters on your plan) on
                the backend. Calls made before it was set stay unpriced.
              </p>
            </div>
          ) : null}

          <Card
            title="Voice cost per day"
            description={`${label} (UTC) · marker is thousands of characters`}
          >
            <ColumnChart
              caption={`Voice cost per day, ${label.toLowerCase()}`}
              valueLabel="cents"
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
          </Card>

          <div className="grid grid-2">
            <Card title="By kind" description={label} flush>
              {voice.byArtifact.length === 0 ? (
                <EmptyState title="Nothing voiced in this range" />
              ) : (
                <BreakdownTable
                  rows={voice.byArtifact}
                  label="Kind"
                  name={(key) =>
                    key === 'voice_repair'
                      ? 'Voice repair (silent audio re-voiced)'
                      : artifactLabel(key)
                  }
                />
              )}
            </Card>
            <Card
              title="By provider"
              description="Who actually voiced it: OpenAI here usually means ElevenLabs failed and the backend fell back"
              flush
            >
              {voice.byProvider.length === 0 ? (
                <EmptyState title="Nothing voiced in this range" />
              ) : (
                <BreakdownTable rows={voice.byProvider} label="Provider" name={providerLabel} />
              )}
            </Card>
          </div>
        </>
      )}

      <Card
        title="Audio storage"
        description="The audio bucket: every moment's voice file and its music mix"
      >
        {storage === null ? (
          <EmptyState title="Storage can't be read by this database role">
            Grant the admin role <code>select</code> on <code>storage.objects</code> to see sizes.
          </EmptyState>
        ) : (
          <div className="stats">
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
      </Card>

      {storage && storage.topUsers.length > 0 ? (
        <Card title="Most audio stored" description="Top 10 people by stored audio, all time" flush>
          <ul className="list">
            {storage.topUsers.map((row) => (
              <li key={row.user_id} className="list-row">
                {row.email || row.name ? (
                  <UserCell id={row.user_id} name={row.name} email={row.email} />
                ) : (
                  <span className="mono muted small">
                    {row.user_id.slice(0, 8)} (account deleted)
                  </span>
                )}
                <span className="list-meta muted">
                  {formatBytes(row.bytes)} · {formatNumber(row.files)} files
                </span>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
    </>
  );
}
