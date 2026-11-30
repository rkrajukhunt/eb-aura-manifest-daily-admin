'use client';

import { useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';

import { Time, UserCell } from '@/components/admin/display';
import { EmptyState } from '@/components/admin/empty-state';
import { FilterBar, FilterSelect, QuickFilters } from '@/components/admin/filters';
import { CardFooterPager, ListRow, ListRows, SubLine } from '@/components/admin/list-rows';
import { PageBody, PageHeader } from '@/components/admin/page-header';
import { QueryError } from '@/components/admin/query-error';
import { SectionCard } from '@/components/admin/section-card';
import { StatCard } from '@/components/admin/stat-card';
import { DataTable } from '@/components/data-table/data-table';
import { DataTablePagination } from '@/components/data-table/pagination';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { unlessDefault, useListParams } from '@/hooks/use-list-params';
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
  parseJobParams,
  qaRules,
  STUCK_AFTER_MINUTES,
  type JobFilter,
} from '@/lib/jobs';
import type { JobsResult } from '@/lib/queries';
import { jobsQuery } from '@/queries/jobs';

const KEYS = ['range', 'filter', 'artifact', 'page'] as const;

type Variant = 'secondary' | 'destructive' | 'outline' | 'default';
const STATUS_VARIANT: Record<string, Variant> = {
  succeeded: 'secondary',
  failed: 'destructive',
  qa_failed: 'destructive',
  queued: 'outline',
  running: 'default',
  retrying: 'default',
};

type Row = JobsResult['rows'][number];
type ArtifactRow = JobsResult['byArtifact'][number];
type ErrorRow = JobsResult['errors'][number];

const num = { className: 'text-right tabular-nums' };

function StatusBadge({ status, stuck }: { status: string; stuck: boolean }) {
  return (
    <Badge variant={stuck ? 'default' : (STATUS_VARIANT[status] ?? 'outline')}>
      {stuck ? 'stuck' : status.replaceAll('_', ' ')}
    </Badge>
  );
}

function ErrorCell({ error, llmError }: { error: string | null; llmError: string | null }) {
  const kind = errorKind(error);
  if (!kind && !llmError) return <span className="text-muted-foreground">—</span>;
  const rules = qaRules(error);
  return (
    <span className="grid">
      {kind ? <span title={error ?? undefined}>{errorLabel(kind)}</span> : null}
      {rules.length > 0 ? <SubLine>{rules.join(', ')}</SubLine> : null}
      {llmError ? <SubLine className="font-mono">LLM: {llmError}</SubLine> : null}
    </span>
  );
}

export function JobsView() {
  const { params, update } = useListParams(KEYS, parseJobParams);
  const query = useQuery(jobsQuery(params));
  const data = query.data;
  const setFilter = (filter: JobFilter) => update({ filter: unlessDefault(filter, 'all') });

  return (
    <PageBody>
      <PageHeader
        title="Generation jobs"
        description={`Every Letter, moment and affirmation the pipeline made, cron-made included. A job counts as stuck after ${STUCK_AFTER_MINUTES} minutes, the backend's own give-up point. Times are the whole job; per-step timing (AI, voice, mix) isn't recorded yet.`}
      />
      <FilterBar>
        <FilterSelect
          label="Range"
          value={params.range}
          options={JOB_RANGES.map((range) => ({ value: range, label: JOB_RANGE_LABELS[range] }))}
          onChange={(range) => update({ range: unlessDefault(range, '7d') })}
        />
        <FilterSelect
          label="Kind"
          value={params.artifact}
          options={(['all', ...JOB_ARTIFACTS] as const).map((artifact) => ({
            value: artifact,
            label: artifact === 'all' ? 'Every kind' : artifactLabel(artifact),
          }))}
          onChange={(artifact) => update({ artifact: unlessDefault(artifact, 'all') })}
        />
      </FilterBar>

      {data ? (
        <Jobs
          data={data}
          page={params.page}
          filter={params.filter}
          rangeLabel={JOB_RANGE_LABELS[params.range]}
          dimmed={query.isPlaceholderData}
          setFilter={setFilter}
          setArtifact={(artifact) => update({ artifact })}
        />
      ) : query.isError ? (
        <QueryError error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        <div className="grid gap-4">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            {Array.from({ length: 6 }, (_, i) => (
              <Skeleton key={i} className="h-28" />
            ))}
          </div>
          <Skeleton className="h-96" />
        </div>
      )}
    </PageBody>
  );
}

function Jobs({
  data,
  page,
  filter,
  rangeLabel,
  dimmed,
  setFilter,
  setArtifact,
}: {
  data: JobsResult;
  page: number;
  filter: JobFilter;
  rangeLabel: string;
  dimmed: boolean;
  setFilter: (filter: JobFilter) => void;
  setArtifact: (artifact: string) => void;
}) {
  const { totals, timeZone } = data;
  const now = Date.parse(data.generatedAt);
  const finished = totals.succeeded + totals.failed;
  const empty = (title: string) => (
    <div className="px-6 pb-6">
      <EmptyState title={title} />
    </div>
  );

  const artifactColumns: ColumnDef<ArtifactRow>[] = [
    {
      accessorKey: 'artifact',
      header: 'Kind',
      cell: ({ row }) => (
        <button
          type="button"
          className="hover:underline"
          onClick={() => setArtifact(row.original.artifact)}
        >
          {artifactLabel(row.original.artifact)}
        </button>
      ),
    },
    {
      accessorKey: 'total',
      header: 'Jobs',
      cell: ({ row }) => formatNumber(row.original.total),
      meta: num,
    },
    {
      accessorKey: 'failed',
      header: 'Failed',
      cell: ({ row }) => (
        <>
          {formatNumber(row.original.failed)}{' '}
          <span className="text-xs text-muted-foreground">
            {formatPercent(row.original.failed, row.original.succeeded + row.original.failed)}
          </span>
        </>
      ),
      meta: num,
    },
    {
      accessorKey: 'p50_ms',
      header: 'Median',
      cell: ({ row }) => formatDuration(row.original.p50_ms),
      meta: num,
    },
    {
      accessorKey: 'p95_ms',
      header: 'p95',
      cell: ({ row }) => formatDuration(row.original.p95_ms),
      meta: num,
    },
  ];

  const errorColumns: ColumnDef<ErrorRow>[] = [
    {
      accessorKey: 'kind',
      header: 'Reason',
      cell: ({ row }) => (
        <span className="grid">
          {errorLabel(row.original.kind)}
          <SubLine className="font-mono">{row.original.kind}</SubLine>
        </span>
      ),
    },
    {
      accessorKey: 'jobs',
      header: 'Jobs',
      cell: ({ row }) => formatNumber(row.original.jobs),
      meta: num,
    },
    {
      accessorKey: 'users',
      header: 'Users',
      cell: ({ row }) => formatNumber(row.original.users),
      meta: num,
    },
    {
      accessorKey: 'last_at',
      header: 'Last',
      cell: ({ row }) => (
        <span className="text-muted-foreground">
          <Time iso={row.original.last_at} timeZone={timeZone} now={now} />
        </span>
      ),
      meta: { className: 'whitespace-nowrap' },
    },
  ];

  const rowColumns: ColumnDef<Row>[] = [
    {
      id: 'when',
      header: 'When',
      cell: ({ row }) => (
        <span className="text-muted-foreground">
          <Time iso={row.original.created_at} timeZone={timeZone} now={now} />
        </span>
      ),
      meta: { className: 'whitespace-nowrap' },
    },
    {
      id: 'user',
      header: 'User',
      cell: ({ row: { original: job } }) =>
        job.email || job.name ? (
          <UserCell id={job.user_id} name={job.name} email={job.email} />
        ) : (
          <span className="font-mono text-xs text-muted-foreground">{job.user_id.slice(0, 8)}</span>
        ),
      meta: { className: 'min-w-48' },
    },
    { id: 'kind', header: 'Kind', cell: ({ row }) => artifactLabel(row.original.artifact) },
    {
      id: 'status',
      header: 'Status',
      cell: ({ row: { original: job } }) => (
        <span className="flex items-center gap-1">
          <StatusBadge status={job.status} stuck={job.stuck} />
          {job.attempt > 1 ? (
            <span className="text-xs text-muted-foreground">×{job.attempt}</span>
          ) : null}
        </span>
      ),
      meta: { className: 'whitespace-nowrap' },
    },
    {
      id: 'took',
      header: 'Took',
      cell: ({ row }) => formatDuration(row.original.latency_ms),
      meta: num,
    },
    {
      id: 'error',
      header: 'Error',
      cell: ({ row }) => <ErrorCell error={row.original.error} llmError={row.original.llm_error} />,
    },
  ];

  return (
    <>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <StatCard label="Jobs" value={formatNumber(totals.total)} hint={rangeLabel} />
        <StatCard
          label="Failure rate"
          value={formatPercent(totals.failed, finished)}
          hint={`${formatNumber(totals.failed)} failed of ${formatNumber(finished)} finished`}
          active={filter === 'failed'}
          onSelect={() => setFilter('failed')}
        />
        <StatCard
          label="Stuck now"
          value={formatNumber(totals.stuck_now)}
          hint={`Running or queued over ${STUCK_AFTER_MINUTES} min`}
          active={filter === 'stuck'}
          onSelect={() => setFilter('stuck')}
        />
        <StatCard
          label="In progress"
          value={formatNumber(totals.in_flight)}
          active={filter === 'in_flight'}
          onSelect={() => setFilter('in_flight')}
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

      <SectionCard
        title={`First moment or Letter never arrived · ${formatNumber(data.firstMomentProblemCount)}`}
        description="Users with no ready moment whose latest job failed or is stuck (any time, not just this range). Newest first, up to 20."
        flush
      >
        {data.firstMomentProblems.length === 0 ? (
          empty('Nobody is waiting on a failed first moment')
        ) : (
          <ListRows>
            {data.firstMomentProblems.map((problem) => (
              <ListRow
                key={problem.user_id}
                meta={
                  <>
                    <span className="text-foreground">{artifactLabel(problem.artifact)}</span>
                    <StatusBadge status={problem.status} stuck={problem.stuck} />
                    {problem.error ? (
                      <span>{errorLabel(errorKind(problem.error) ?? '')}</span>
                    ) : null}
                    <Time iso={problem.created_at} timeZone={timeZone} now={now} />
                  </>
                }
              >
                <UserCell id={problem.user_id} name={problem.name} email={problem.email} />
              </ListRow>
            ))}
          </ListRows>
        )}
      </SectionCard>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <SectionCard title="By kind" description={rangeLabel} flush>
          {data.byArtifact.length === 0 ? (
            empty('No jobs in this range')
          ) : (
            <DataTable
              plain
              columns={artifactColumns}
              data={data.byArtifact}
              getRowId={(row) => row.artifact}
              caption="Jobs by kind"
            />
          )}
        </SectionCard>
        <SectionCard title="Why jobs failed" description={rangeLabel} flush>
          {data.errors.length === 0 ? (
            empty('No failures in this range')
          ) : (
            <DataTable
              plain
              columns={errorColumns}
              data={data.errors}
              getRowId={(row) => row.kind}
              caption="Failure reasons"
            />
          )}
        </SectionCard>
      </div>

      <SectionCard
        title={`${JOB_FILTER_LABELS[filter]} jobs`}
        description={`${rangeLabel} · newest first`}
        action={
          <QuickFilters
            items={JOB_FILTERS.map((value) => ({ value, label: JOB_FILTER_LABELS[value] }))}
            isActive={(item) => item.value === filter}
            onSelect={(item) => setFilter(item.value)}
          />
        }
        flush
      >
        {data.total === 0 ? (
          empty('No jobs match')
        ) : (
          <>
            <DataTable
              plain
              columns={rowColumns}
              data={data.rows}
              getRowId={(row) => row.id}
              caption="Jobs"
              className={dimmed ? 'opacity-60 transition-opacity' : ''}
            />
            <CardFooterPager>
              <DataTablePagination page={page} pageSize={data.pageSize} total={data.total} />
            </CardFooterPager>
          </>
        )}
      </SectionCard>
    </>
  );
}
