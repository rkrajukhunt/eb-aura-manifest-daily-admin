import type { Metadata } from 'next';
import Link from 'next/link';

import { Pagination } from '@/components/pagination';
import { Badge, Card, EmptyState, PageHeader, StatCard, Time, UserCell } from '@/components/ui';
import { requireAdmin } from '@/lib/auth';
import { formatDuration, formatNumber, formatPercent } from '@/lib/format';
import {
  artifactLabel,
  errorKind,
  errorLabel,
  JOB_ARTIFACTS,
  JOB_FILTER_LABELS,
  JOB_FILTERS,
  JOB_RANGE_LABELS,
  JOB_RANGES,
  jobUrlParams,
  parseJobParams,
  qaRules,
  STUCK_AFTER_MINUTES,
  type JobParams,
  type RawParams,
} from '@/lib/jobs';
import { withParams } from '@/lib/params';
import { getJobs } from '@/lib/queries';

export const metadata: Metadata = { title: 'Generation jobs' };

const STATUS_TONE: Record<string, 'success' | 'danger' | 'neutral' | 'ember'> = {
  succeeded: 'success',
  failed: 'danger',
  qa_failed: 'danger',
  queued: 'neutral',
  running: 'ember',
  retrying: 'ember',
};

function href(params: JobParams, changes: Partial<Record<keyof JobParams, string | undefined>>) {
  return `/jobs${withParams(jobUrlParams(params), changes)}`;
}

function ErrorCell({ error, llmError }: { error: string | null; llmError: string | null }) {
  const kind = errorKind(error);
  if (!kind && !llmError) return <span className="muted">—</span>;
  const rules = qaRules(error);
  return (
    <>
      {kind ? <span title={error ?? undefined}>{errorLabel(kind)}</span> : null}
      {rules.length > 0 ? <span className="muted small block">{rules.join(', ')}</span> : null}
      {llmError ? <span className="mono muted small block">LLM: {llmError}</span> : null}
    </>
  );
}

export default async function JobsPage({ searchParams }: { searchParams: Promise<RawParams> }) {
  await requireAdmin();
  const params = parseJobParams(await searchParams);
  const data = await getJobs(params);
  const { totals, timeZone } = data;
  const now = Date.parse(data.generatedAt);
  const finished = totals.succeeded + totals.failed;

  return (
    <>
      <PageHeader
        title="Generation jobs"
        subtitle={`Every Letter, moment and affirmation the pipeline made, cron-made included. A job counts as stuck after ${STUCK_AFTER_MINUTES} minutes, the backend's own give-up point. Times are the whole job; per-step timing (AI, voice, mix) isn't recorded yet.`}
      />

      <nav className="chips" aria-label="Range">
        {JOB_RANGES.map((range) => (
          <Link
            key={range}
            href={href(params, { range: range === '7d' ? undefined : range })}
            className={`chip${params.range === range ? ' chip-active' : ''}`}
            aria-current={params.range === range ? 'true' : undefined}
          >
            {JOB_RANGE_LABELS[range]}
          </Link>
        ))}
      </nav>
      <nav className="chips" aria-label="Artifact">
        {(['all', ...JOB_ARTIFACTS] as const).map((artifact) => (
          <Link
            key={artifact}
            href={href(params, { artifact: artifact === 'all' ? undefined : artifact })}
            className={`chip${params.artifact === artifact ? ' chip-active' : ''}`}
            aria-current={params.artifact === artifact ? 'true' : undefined}
          >
            {artifact === 'all' ? 'Every kind' : artifactLabel(artifact)}
          </Link>
        ))}
      </nav>

      <div className="stats">
        <StatCard
          label="Jobs"
          value={formatNumber(totals.total)}
          hint={JOB_RANGE_LABELS[params.range]}
          tone="ember"
        />
        <StatCard
          label="Failure rate"
          value={formatPercent(totals.failed, finished)}
          hint={`${formatNumber(totals.failed)} failed of ${formatNumber(finished)} finished`}
          href={href(params, { filter: 'failed' })}
          tone={totals.failed > 0 ? 'gold' : 'default'}
        />
        <StatCard
          label="Stuck now"
          value={formatNumber(totals.stuck_now)}
          hint={`Running or queued over ${STUCK_AFTER_MINUTES} min`}
          href={href(params, { filter: 'stuck' })}
          tone={totals.stuck_now > 0 ? 'gold' : 'default'}
        />
        <StatCard
          label="In progress"
          value={formatNumber(totals.in_flight)}
          href={href(params, { filter: 'in_flight' })}
        />
        <StatCard
          label="Time to finish"
          value={formatDuration(totals.p50_ms)}
          hint={`median · p95 ${formatDuration(totals.p95_ms)}`}
        />
        <StatCard
          label="Attempts per job"
          value={totals.avg_attempts === null ? '—' : totals.avg_attempts.toFixed(2)}
          hint="average, finished jobs"
        />
      </div>

      <Card
        title={`First moment or Letter never arrived · ${formatNumber(data.firstMomentProblemCount)}`}
        description="Users with no ready moment whose latest job failed or is stuck (any time, not just this range). Newest first, up to 20."
        flush
      >
        {data.firstMomentProblems.length === 0 ? (
          <EmptyState title="Nobody is waiting on a failed first moment" />
        ) : (
          <ul className="list">
            {data.firstMomentProblems.map((problem) => (
              <li key={problem.user_id} className="list-row">
                <UserCell id={problem.user_id} name={problem.name} email={problem.email} />
                <span className="list-meta">
                  <span>{artifactLabel(problem.artifact)}</span>{' '}
                  <Badge tone={problem.stuck ? 'ember' : 'danger'}>
                    {problem.stuck ? 'stuck' : problem.status.replaceAll('_', ' ')}
                  </Badge>{' '}
                  {problem.error ? (
                    <span className="muted small">
                      {errorLabel(errorKind(problem.error) ?? '')}
                    </span>
                  ) : null}{' '}
                  <span className="muted">
                    <Time iso={problem.created_at} timeZone={timeZone} now={now} />
                  </span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <div className="grid grid-2">
        <Card title="By kind" description={JOB_RANGE_LABELS[params.range]} flush>
          {data.byArtifact.length === 0 ? (
            <EmptyState title="No jobs in this range" />
          ) : (
            <div className="table-wrap">
              <table className="table table-compact">
                <thead>
                  <tr>
                    <th scope="col">Kind</th>
                    <th scope="col" className="num">
                      Jobs
                    </th>
                    <th scope="col" className="num">
                      Failed
                    </th>
                    <th scope="col" className="num">
                      Median
                    </th>
                    <th scope="col" className="num">
                      p95
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {data.byArtifact.map((row) => (
                    <tr key={row.artifact}>
                      <td>
                        <Link
                          href={href(params, { artifact: row.artifact })}
                          className="link-quiet"
                        >
                          {artifactLabel(row.artifact)}
                        </Link>
                      </td>
                      <td className="num">{formatNumber(row.total)}</td>
                      <td className="num">
                        {formatNumber(row.failed)}{' '}
                        <span className="muted small">
                          {formatPercent(row.failed, row.succeeded + row.failed)}
                        </span>
                      </td>
                      <td className="num">{formatDuration(row.p50_ms)}</td>
                      <td className="num">{formatDuration(row.p95_ms)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card title="Why jobs failed" description={JOB_RANGE_LABELS[params.range]} flush>
          {data.errors.length === 0 ? (
            <EmptyState title="No failures in this range" />
          ) : (
            <div className="table-wrap">
              <table className="table table-compact">
                <thead>
                  <tr>
                    <th scope="col">Reason</th>
                    <th scope="col" className="num">
                      Jobs
                    </th>
                    <th scope="col" className="num">
                      Users
                    </th>
                    <th scope="col">Last</th>
                  </tr>
                </thead>
                <tbody>
                  {data.errors.map((row) => (
                    <tr key={row.kind}>
                      <td>
                        {errorLabel(row.kind)}
                        <span className="mono muted small block">{row.kind}</span>
                      </td>
                      <td className="num">{formatNumber(row.jobs)}</td>
                      <td className="num">{formatNumber(row.users)}</td>
                      <td className="nowrap muted">
                        <Time iso={row.last_at} timeZone={timeZone} now={now} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>

      <nav className="chips" aria-label="Status">
        {JOB_FILTERS.map((filter) => (
          <Link
            key={filter}
            href={href(params, { filter: filter === 'all' ? undefined : filter })}
            className={`chip${params.filter === filter ? ' chip-active' : ''}`}
            aria-current={params.filter === filter ? 'true' : undefined}
          >
            {JOB_FILTER_LABELS[filter]}
          </Link>
        ))}
      </nav>

      <Card
        title={`${JOB_FILTER_LABELS[params.filter]} jobs`}
        description={`${JOB_RANGE_LABELS[params.range]} · newest first`}
        flush
      >
        {data.total === 0 ? (
          <EmptyState title="No jobs match" />
        ) : (
          <>
            <div className="table-wrap">
              <table className="table table-compact">
                <thead>
                  <tr>
                    <th scope="col">When</th>
                    <th scope="col">User</th>
                    <th scope="col">Kind</th>
                    <th scope="col">Status</th>
                    <th scope="col" className="num">
                      Took
                    </th>
                    <th scope="col">Error</th>
                  </tr>
                </thead>
                <tbody>
                  {data.rows.map((job) => (
                    <tr key={job.id}>
                      <td className="nowrap muted">
                        <Time iso={job.created_at} timeZone={timeZone} now={now} />
                      </td>
                      <td>
                        {job.email || job.name ? (
                          <UserCell id={job.user_id} name={job.name} email={job.email} />
                        ) : (
                          <span className="mono muted small">{job.user_id.slice(0, 8)}</span>
                        )}
                      </td>
                      <td>{artifactLabel(job.artifact)}</td>
                      <td className="nowrap">
                        <Badge tone={job.stuck ? 'ember' : (STATUS_TONE[job.status] ?? 'neutral')}>
                          {job.stuck ? 'stuck' : job.status.replaceAll('_', ' ')}
                        </Badge>
                        {job.attempt > 1 ? (
                          <span className="muted small"> ×{job.attempt}</span>
                        ) : null}
                      </td>
                      <td className="num">{formatDuration(job.latency_ms)}</td>
                      <td>
                        <ErrorCell error={job.error} llmError={job.llm_error} />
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
              basePath="/jobs"
              params={jobUrlParams(params)}
            />
          </>
        )}
      </Card>
    </>
  );
}
