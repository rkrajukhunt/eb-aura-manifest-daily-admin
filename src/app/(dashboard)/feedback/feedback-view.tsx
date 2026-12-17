'use client';

import { useQuery } from '@tanstack/react-query';
import { LifeBuoy } from 'lucide-react';

import { Time, UserCell } from '@/components/admin/display';
import { EmptyState } from '@/components/admin/empty-state';
import { RangeTabs } from '@/components/admin/filters';
import { PageBody, PageHeader } from '@/components/admin/page-header';
import { QueryError } from '@/components/admin/query-error';
import { SectionCard } from '@/components/admin/section-card';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { unlessDefault, useListParams } from '@/hooks/use-list-params';
import {
  countLine,
  FEEDBACK_RANGE_LABELS,
  FEEDBACK_RANGES,
  goalLabel,
  momentTypeLabel,
  parseFeedbackParams,
} from '@/lib/feedback';
import { formatDate } from '@/lib/format';
import type { FeedbackResult, FeedbackRow } from '@/lib/queries';
import { feedbackQuery } from '@/queries/feedback';

const KEYS = ['range'] as const;

export function FeedbackView() {
  const { params, update } = useListParams(KEYS, parseFeedbackParams);
  const query = useQuery(feedbackQuery(params));

  return (
    <PageBody>
      <PageHeader
        title="Moment feedback"
        description="Notes people send from the player (“Something sound off?”) about one of their own moments. Newest first. Nothing is done with them automatically."
      />
      <RangeTabs
        label="Range"
        value={params.range}
        options={FEEDBACK_RANGES.map((range) => ({
          value: range,
          label: FEEDBACK_RANGE_LABELS[range],
        }))}
        onChange={(range) => update({ range: unlessDefault(range, '30d') })}
      />
      {query.data ? (
        <Feedback data={query.data} label={FEEDBACK_RANGE_LABELS[params.range]} />
      ) : query.isError ? (
        <QueryError error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        <Skeleton className="h-96" />
      )}
    </PageBody>
  );
}

function Feedback({ data, label }: { data: FeedbackResult; label: string }) {
  if (!data.available) {
    return (
      <EmptyState title="Moment feedback isn't set up on this database yet">
        The page reads <code>moment_feedback</code> (migration{' '}
        <code>20261217120000_moment_feedback</code>). It appears after that backend deploy.
      </EmptyState>
    );
  }
  const now = Date.parse(data.generatedAt);
  return (
    <SectionCard
      title={countLine(data.total, data.rows.length)}
      description={
        data.crisis > 0
          ? `${label} · ${data.crisis} with crisis words, where support was shown`
          : label
      }
      flush
    >
      {data.rows.length === 0 ? (
        <div className="px-6 pb-6">
          <EmptyState title="No notes in this range">
            Notes sent from the player’s “Something sound off?” appear here.
          </EmptyState>
        </div>
      ) : (
        <ul className="divide-y border-t">
          {data.rows.map((row) => (
            <Note key={row.id} row={row} timeZone={data.timeZone} now={now} />
          ))}
        </ul>
      )}
    </SectionCard>
  );
}

function Note({ row, timeZone, now }: { row: FeedbackRow; timeZone: string; now: number }) {
  return (
    <li className="grid gap-3 px-6 py-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <UserCell id={row.user_id} name={row.name} email={row.email} />
        <span className="text-xs text-muted-foreground">
          Sent <Time iso={row.created_at} timeZone={timeZone} now={now} />
        </span>
      </div>
      {row.crisis_flagged ? (
        <Badge variant="destructive" className="w-fit">
          <LifeBuoy aria-hidden />
          Crisis words — support was shown
        </Badge>
      ) : null}
      <p className="max-w-prose text-sm leading-relaxed whitespace-pre-wrap">{row.note}</p>
      <div className="grid gap-1.5 rounded-md border bg-muted/30 px-3 py-2 text-sm">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-medium">
            {row.moment_title?.trim() || <span className="text-muted-foreground">Untitled</span>}
          </span>
          <Badge variant="secondary">{momentTypeLabel(row.moment_type)}</Badge>
          <Badge variant="outline">{goalLabel(row.moment_goal)}</Badge>
          {row.moment_created_at ? (
            <span className="text-xs text-muted-foreground">
              Made {formatDate(row.moment_created_at, timeZone)}
            </span>
          ) : null}
        </div>
        {row.moment_body ? (
          <details>
            <summary className="cursor-pointer text-xs text-muted-foreground hover:text-foreground">
              Read the moment
            </summary>
            <p className="mt-2 max-w-prose text-sm leading-relaxed whitespace-pre-wrap">
              {row.moment_body}
            </p>
          </details>
        ) : (
          <span className="text-xs text-muted-foreground">This moment has no words saved.</span>
        )}
      </div>
    </li>
  );
}
