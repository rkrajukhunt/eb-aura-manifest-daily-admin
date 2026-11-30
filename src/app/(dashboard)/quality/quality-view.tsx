'use client';

import { useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';

import { KeyValues, Time } from '@/components/admin/display';
import { EmptyState } from '@/components/admin/empty-state';
import { RangeTabs } from '@/components/admin/filters';
import { SubLine } from '@/components/admin/list-rows';
import { PageBody, PageHeader } from '@/components/admin/page-header';
import { QueryError } from '@/components/admin/query-error';
import { SectionCard } from '@/components/admin/section-card';
import { StatCard } from '@/components/admin/stat-card';
import { DataTable } from '@/components/data-table/data-table';
import { Skeleton } from '@/components/ui/skeleton';
import { unlessDefault, useListParams } from '@/hooks/use-list-params';
import { formatNumber, formatPercent } from '@/lib/format';
import { artifactLabel } from '@/lib/jobs';
import {
  parseQualityParams,
  qaRuleLabel,
  QUALITY_RANGE_LABELS,
  QUALITY_RANGES,
} from '@/lib/quality';
import type { QualityResult } from '@/lib/queries';
import { qualityQuery } from '@/queries/quality';

const KEYS = ['range'] as const;
const num = { className: 'text-right tabular-nums' };

type RuleRow = QualityResult['rules'][number];
type KindRow = QualityResult['byArtifact'][number];

const RULE_COLUMNS: ColumnDef<RuleRow>[] = [
  {
    id: 'rule',
    header: 'Rule',
    cell: ({ row }) => (
      <span className="grid">
        {qaRuleLabel(row.original.rule)}
        <SubLine className="font-mono">{row.original.rule}</SubLine>
      </span>
    ),
  },
  { id: 'jobs', header: 'Jobs', cell: ({ row }) => formatNumber(row.original.jobs), meta: num },
];

const KIND_COLUMNS: ColumnDef<KindRow>[] = [
  { id: 'kind', header: 'Kind', cell: ({ row }) => artifactLabel(row.original.artifact) },
  {
    id: 'finished',
    header: 'Finished',
    cell: ({ row }) => formatNumber(row.original.finished),
    meta: num,
  },
  {
    id: 'rejected',
    header: 'Rejected',
    cell: ({ row }) => (
      <>
        {formatNumber(row.original.qa_failed)}{' '}
        <span className="text-xs text-muted-foreground">
          {formatPercent(row.original.qa_failed, row.original.finished)}
        </span>
      </>
    ),
    meta: num,
  },
];

export function QualityView() {
  const { params, update } = useListParams(KEYS, parseQualityParams);
  const query = useQuery(qualityQuery(params));

  return (
    <PageBody>
      <PageHeader
        title="Quality & safety"
        description="Counts only: how often generated writing is rejected by the quality checks, how often people refine a moment, and how often the crisis check runs. No text is shown or read."
      />
      <RangeTabs
        label="Range"
        value={params.range}
        options={QUALITY_RANGES.map((range) => ({
          value: range,
          label: QUALITY_RANGE_LABELS[range],
        }))}
        onChange={(range) => update({ range: unlessDefault(range, '30d') })}
      />
      {query.data ? (
        <Quality data={query.data} label={QUALITY_RANGE_LABELS[params.range]} />
      ) : query.isError ? (
        <QueryError error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        <Skeleton className="h-96" />
      )}
    </PageBody>
  );
}

function Quality({ data, label }: { data: QualityResult; label: string }) {
  const { totals, crisis, timeZone } = data;
  const now = Date.parse(data.generatedAt);
  return (
    <>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        <StatCard
          label="Rejected by QA"
          value={formatPercent(totals.qa_failed, totals.finished)}
          hint={`${formatNumber(totals.qa_failed)} of ${formatNumber(totals.finished)} finished jobs`}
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
        />
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <SectionCard title="Quality check rejections by rule" description={label} flush>
          {data.rules.length === 0 ? (
            <div className="px-6 pb-6">
              <EmptyState title="Nothing rejected in this range" />
            </div>
          ) : (
            <DataTable
              plain
              columns={RULE_COLUMNS}
              data={data.rules}
              getRowId={(r) => r.rule}
              caption="Rejections by rule"
            />
          )}
        </SectionCard>
        <SectionCard title="Rejections by kind" description={label} flush>
          {data.byArtifact.length === 0 ? (
            <div className="px-6 pb-6">
              <EmptyState title="No jobs in this range" />
            </div>
          ) : (
            <DataTable
              plain
              columns={KIND_COLUMNS}
              data={data.byArtifact}
              getRowId={(r) => r.artifact}
              caption="Rejections by kind"
            />
          )}
        </SectionCard>
      </div>

      <SectionCard title="Crisis path" description={label}>
        {crisis === null ? (
          <EmptyState title="LLM usage tracking isn't set up on this database">
            The crisis check is counted from <code>llm_usage</code> (migration{' '}
            <code>20261126010000_llm_usage</code>, #32).
          </EmptyState>
        ) : (
          <div className="grid gap-4">
            <p className="max-w-prose text-sm text-muted-foreground">
              Free text she types (a Manifest wish, a refine note, a goal) goes through a keyword
              check first; only when that flags something does the AI classifier run, and each run
              is counted here. The confirmed outcome isn&apos;t stored, so this is how often the
              crisis path was <em>checked</em>, not how often it was confirmed. When it is
              confirmed, she sees the support screen instead of a generated moment.
            </p>
            <KeyValues
              items={[
                { label: 'Checks run', value: formatNumber(crisis.checks) },
                { label: 'People', value: formatNumber(crisis.users) },
                { label: 'Checks that errored', value: formatNumber(crisis.failed_calls) },
                {
                  label: 'Last check',
                  value: crisis.last_at ? (
                    <Time iso={crisis.last_at} timeZone={timeZone} now={now} />
                  ) : (
                    '—'
                  ),
                },
              ]}
            />
          </div>
        )}
      </SectionCard>
    </>
  );
}
