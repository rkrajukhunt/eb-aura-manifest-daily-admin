import type { Metadata } from 'next';
import Link from 'next/link';

import { Card, EmptyState, PageHeader, StatCard } from '@/components/ui';
import { requireAdmin } from '@/lib/auth';
import { formatNumber, formatPercent } from '@/lib/format';
import {
  cohortReady,
  FUNNEL_RANGE_LABELS,
  FUNNEL_RANGES,
  funnelRows,
  parseFunnelParams,
  RETENTION_DAYS,
  type FunnelStep,
  type RawParams,
  type RetentionDay,
} from '@/lib/funnel';
import { screenInfo } from '@/lib/onboarding';
import { getFunnel, type RetentionCohort } from '@/lib/queries';

export const metadata: Metadata = { title: 'Funnel & retention' };

function pct(value: number | null): string {
  return value === null ? '—' : `${Math.round(value * 100)}%`;
}

function weekLabel(day: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
  }).format(new Date(`${day}T12:00:00Z`));
}

function RetentionCell({
  cohort,
  day,
  now,
}: {
  cohort: RetentionCohort;
  day: RetentionDay;
  now: number;
}) {
  if (!cohortReady(cohort.week_end, day, now)) return <span className="muted">not yet</span>;
  const count = day === 1 ? cohort.d1 : day === 7 ? cohort.d7 : cohort.d30;
  return (
    <span title={`${formatNumber(count)} of ${formatNumber(cohort.size)}`}>
      {formatPercent(count, cohort.size)}
    </span>
  );
}

export default async function FunnelPage({ searchParams }: { searchParams: Promise<RawParams> }) {
  await requireAdmin();
  const params = parseFunnelParams(await searchParams);
  const data = await getFunnel(params);
  const now = Date.parse(data.generatedAt);

  const steps: FunnelStep[] = [
    { key: 'signed_up', label: 'Signed up', users: data.signedUp },
    { key: 'started', label: 'Answered a first question', users: data.startedOnboarding },
    ...data.screens.map((screen) => {
      const info = screenInfo(screen.screen_id);
      return {
        key: `screen:${screen.screen_id}`,
        label: `${info.step} · ${info.question}`,
        users: screen.users,
      };
    }),
    { key: 'finished', label: 'Finished onboarding', users: data.finishedOnboarding },
    { key: 'letter_ready', label: 'Letter ready', users: data.letterReady },
    { key: 'letter_kept', label: 'Heard the Letter to the end', users: data.letterKept },
    { key: 'subscribed', label: 'Started a trial or paid', users: data.subscribed },
  ];
  const rows = funnelRows(steps);
  const biggestDrop = rows
    .slice(1)
    .reduce<(typeof rows)[number] | null>(
      (worst, row) => (row.dropped > (worst?.dropped ?? 0) ? row : worst),
      null,
    );

  return (
    <>
      <PageHeader
        title="Funnel & retention"
        subtitle="Where new people stop in onboarding, and how many come back. Signed-in accounts only; sandbox and internal test accounts are left out. Ritual completion and streaks are kept on the phone only, so they can't be shown here."
      />

      <nav className="chips" aria-label="Who">
        {FUNNEL_RANGES.map((range) => (
          <Link
            key={range}
            href={range === '90d' ? '/funnel' : `/funnel?range=${range}`}
            className={`chip${params.range === range ? ' chip-active' : ''}`}
            aria-current={params.range === range ? 'true' : undefined}
          >
            {FUNNEL_RANGE_LABELS[range]}
          </Link>
        ))}
      </nav>

      <div className="stats">
        <StatCard label="Signed up" value={formatNumber(data.signedUp)} tone="ember" />
        <StatCard
          label="Finished onboarding"
          value={formatPercent(data.finishedOnboarding, data.signedUp)}
          hint={`${formatNumber(data.finishedOnboarding)} people`}
        />
        <StatCard
          label="Heard the Letter"
          value={formatPercent(data.letterKept, data.signedUp)}
          hint={`${formatNumber(data.letterKept)} people`}
        />
        <StatCard
          label="Trial or paid"
          value={formatPercent(data.subscribed, data.signedUp)}
          hint={`${formatNumber(data.subscribed)} people`}
        />
        <StatCard
          label="Biggest drop"
          value={biggestDrop ? formatNumber(biggestDrop.dropped) : '—'}
          hint={biggestDrop ? `lost before “${biggestDrop.label}”` : 'No drop-off yet'}
          tone={biggestDrop ? 'gold' : 'default'}
        />
      </div>

      <Card
        title="Onboarding funnel"
        description={`${FUNNEL_RANGE_LABELS[params.range]} · each step counts people who reached it at least once, in flow order`}
        flush
      >
        {data.signedUp === 0 ? (
          <EmptyState title="No sign-ups in this range" />
        ) : (
          <div className="table-wrap">
            <table className="table table-compact">
              <thead>
                <tr>
                  <th scope="col">Step</th>
                  <th scope="col" className="num">
                    People
                  </th>
                  <th scope="col" className="num">
                    Of sign-ups
                  </th>
                  <th scope="col" className="num">
                    Of step before
                  </th>
                  <th scope="col" className="num">
                    Lost
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.key}>
                    <td>
                      {row.label}
                      <span
                        className="funnel-bar"
                        style={{ width: `${Math.round((row.ofStart ?? 0) * 100)}%` }}
                        aria-hidden
                      />
                    </td>
                    <td className="num">{formatNumber(row.users)}</td>
                    <td className="num">{pct(row.ofStart)}</td>
                    <td className="num">{pct(row.ofPrevious)}</td>
                    <td className="num">{row.dropped > 0 ? formatNumber(row.dropped) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card
        title="Retention by sign-up week"
        description="Share of each week's sign-ups who did something in the app on day 1, 7 and 30 after signing up (UTC weeks, last 12). “Not yet” until every person in the week has reached that day."
        flush
      >
        {data.cohorts.length === 0 ? (
          <EmptyState title="No recent sign-ups" />
        ) : (
          <div className="table-wrap">
            <table className="table table-compact">
              <thead>
                <tr>
                  <th scope="col">Week of</th>
                  <th scope="col" className="num">
                    Signed up
                  </th>
                  {RETENTION_DAYS.map((day) => (
                    <th key={day} scope="col" className="num">
                      Day {day}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.cohorts.map((cohort) => (
                  <tr key={cohort.week}>
                    <td className="nowrap">
                      {weekLabel(cohort.week)} – {weekLabel(cohort.week_end)}
                    </td>
                    <td className="num">{formatNumber(cohort.size)}</td>
                    {RETENTION_DAYS.map((day) => (
                      <td key={day} className="num">
                        <RetentionCell cohort={cohort} day={day} now={now} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
