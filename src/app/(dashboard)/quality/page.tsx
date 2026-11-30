import type { Metadata } from 'next';
import Link from 'next/link';

import { Card, EmptyState, PageHeader, StatCard, Time } from '@/components/ui';
import { requireAdmin } from '@/lib/auth';
import { formatNumber, formatPercent } from '@/lib/format';
import {
  parseQualityParams,
  qaRuleLabel,
  QUALITY_RANGE_LABELS,
  QUALITY_RANGES,
  type RawParams,
} from '@/lib/quality';
import { getQuality } from '@/lib/queries';

export const metadata: Metadata = { title: 'Quality & safety' };

/** The pipeline's kinds, as on the Jobs page. */
const ARTIFACT_LABELS: Record<string, string> = {
  letter: 'Letter',
  daily: 'Daily moment',
  ondemand: 'Manifest',
  refine: 'Refine',
  affirmation_daily: 'Daily affirmation',
  affirmation_guided: 'Guided affirmation',
  milestone: 'Milestone letter',
  winback: 'Win-back',
};

export default async function QualityPage({ searchParams }: { searchParams: Promise<RawParams> }) {
  await requireAdmin();
  const params = parseQualityParams(await searchParams);
  const data = await getQuality(params);
  const { totals, crisis, timeZone } = data;
  const now = Date.parse(data.generatedAt);
  const label = QUALITY_RANGE_LABELS[params.range];

  return (
    <>
      <PageHeader
        title="Quality & safety"
        subtitle="Counts only: how often generated writing is rejected by the quality checks, how often people refine a moment, and how often the crisis check runs. No text is shown or read."
      />

      <nav className="chips" aria-label="Range">
        {QUALITY_RANGES.map((range) => (
          <Link
            key={range}
            href={range === '30d' ? '/quality' : `/quality?range=${range}`}
            className={`chip${params.range === range ? ' chip-active' : ''}`}
            aria-current={params.range === range ? 'true' : undefined}
          >
            {QUALITY_RANGE_LABELS[range]}
          </Link>
        ))}
      </nav>

      <div className="stats">
        <StatCard
          label="Rejected by QA"
          value={formatPercent(totals.qa_failed, totals.finished)}
          hint={`${formatNumber(totals.qa_failed)} of ${formatNumber(totals.finished)} finished jobs`}
          tone={totals.qa_failed > 0 ? 'gold' : 'default'}
        />
        <StatCard
          label="Needed a retry"
          value={formatPercent(totals.retried, totals.finished)}
          hint={`${formatNumber(totals.retried)} jobs took more than one attempt`}
        />
        <StatCard
          label="Refines"
          value={formatNumber(totals.refine_jobs)}
          hint={`by ${formatNumber(totals.refine_users)} people`}
        />
        <StatCard
          label="Moments that are refines"
          value={formatPercent(totals.refined_moments, totals.ready_moments)}
          hint={`${formatNumber(totals.refined_moments)} of ${formatNumber(totals.ready_moments)} ready moments`}
        />
        <StatCard
          label="Crisis checks run"
          value={crisis ? formatNumber(crisis.checks) : '—'}
          hint={
            crisis
              ? `for ${formatNumber(crisis.users)} people`
              : 'LLM usage tracking (#32) not on this database'
          }
          tone={crisis && crisis.checks > 0 ? 'ember' : 'default'}
        />
      </div>

      <div className="grid grid-2">
        <Card title="Quality check rejections by rule" description={label} flush>
          {data.rules.length === 0 ? (
            <EmptyState title="Nothing rejected in this range" />
          ) : (
            <div className="table-wrap">
              <table className="table table-compact">
                <thead>
                  <tr>
                    <th scope="col">Rule</th>
                    <th scope="col" className="num">
                      Jobs
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {data.rules.map((row) => (
                    <tr key={row.rule}>
                      <td>
                        {qaRuleLabel(row.rule)}
                        <span className="mono muted small block">{row.rule}</span>
                      </td>
                      <td className="num">{formatNumber(row.jobs)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card title="Rejections by kind" description={label} flush>
          {data.byArtifact.length === 0 ? (
            <EmptyState title="No jobs in this range" />
          ) : (
            <div className="table-wrap">
              <table className="table table-compact">
                <thead>
                  <tr>
                    <th scope="col">Kind</th>
                    <th scope="col" className="num">
                      Finished
                    </th>
                    <th scope="col" className="num">
                      Rejected
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {data.byArtifact.map((row) => (
                    <tr key={row.artifact}>
                      <td>{ARTIFACT_LABELS[row.artifact] ?? row.artifact.replaceAll('_', ' ')}</td>
                      <td className="num">{formatNumber(row.finished)}</td>
                      <td className="num">
                        {formatNumber(row.qa_failed)}{' '}
                        <span className="muted small">
                          {formatPercent(row.qa_failed, row.finished)}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>

      <Card title="Crisis path" description={label}>
        {crisis === null ? (
          <EmptyState title="LLM usage tracking isn't set up on this database">
            The crisis check is counted from <code>llm_usage</code> (migration
            <code> 20261126010000_llm_usage</code>, #32).
          </EmptyState>
        ) : (
          <>
            <p className="muted">
              Free text she types (a Manifest wish, a refine note, a goal) goes through a keyword
              check first; only when that flags something does the AI classifier run, and each run
              is counted here. The confirmed outcome isn&apos;t stored, so this is how often the
              crisis path was <em>checked</em>, not how often it was confirmed. When it is
              confirmed, she sees the support screen instead of a generated moment.
            </p>
            <dl className="kv">
              {[
                ['Checks run', formatNumber(crisis.checks)],
                ['People', formatNumber(crisis.users)],
                ['Checks that errored', formatNumber(crisis.failed_calls)],
                [
                  'Last check',
                  crisis.last_at ? (
                    <Time iso={crisis.last_at} timeZone={timeZone} now={now} />
                  ) : (
                    '—'
                  ),
                ],
              ].map(([term, value]) => (
                <div key={String(term)} className="kv-row">
                  <dt>{term}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          </>
        )}
      </Card>
    </>
  );
}
