'use client';

import { useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { ChevronRight } from 'lucide-react';
import { notFound } from 'next/navigation';

import { KeyValues, Time } from '@/components/admin/display';
import { EmptyState } from '@/components/admin/empty-state';
import { CardFooterPager, ListRow, ListRows, SubLine, Tags } from '@/components/admin/list-rows';
import { PageBody } from '@/components/admin/page-header';
import { QueryError } from '@/components/admin/query-error';
import { SectionCard } from '@/components/admin/section-card';
import { DataTable } from '@/components/data-table/data-table';
import { DataTablePagination } from '@/components/data-table/pagination';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { useListParams } from '@/hooks/use-list-params';
import { formatDate, formatDateTime, formatDuration, formatNumber } from '@/lib/format';
import type { UserDataPageData } from '@/lib/loaders';
import {
  formatAnswer,
  groupAnswers,
  screenInfo,
  type AnswerRow,
  type FormattedAnswer,
} from '@/lib/onboarding';
import {
  parseUserDataParams,
  USER_DATA_LISTS,
  type UserDataList,
  type UserDataPages,
} from '@/lib/params';
import { ApiError } from '@/queries/fetch-json';
import { userDataQuery } from '@/queries/user';

import { UserHeader } from './user-header';

const MOMENT_LABELS: Record<string, string> = {
  letter: 'Letter',
  daily: 'Daily',
  ondemand: 'Manifest',
  milestone: 'Milestone',
  winback: 'Win-back',
};

const MOMENT_VARIANT: Record<string, 'secondary' | 'destructive' | 'outline' | 'default'> = {
  ready: 'secondary',
  failed: 'destructive',
  forming: 'default',
  generating: 'default',
};

type AnswerGroup = ReturnType<typeof groupAnswers>[number];

function Answer({ value }: { value: FormattedAnswer }) {
  switch (value.kind) {
    case 'none':
      return <span className="text-muted-foreground">—</span>;
    case 'text':
      return <span className="whitespace-pre-wrap">{value.text}</span>;
    case 'chips':
      return <Tags items={value.items} />;
    case 'groups':
      return (
        <span className="grid gap-1.5">
          {value.groups.map((group) => (
            <span key={group.label} className="grid gap-0.5">
              <span className="text-xs text-muted-foreground">{group.label}</span>
              <Tags items={group.items} />
            </span>
          ))}
        </span>
      );
  }
}

function AnswerCell({ row }: { row: AnswerRow }) {
  return row.skipped ? (
    <Badge variant="outline">Skipped</Badge>
  ) : (
    <Answer value={formatAnswer(row.screen_id, row.answer)} />
  );
}

/** A native disclosure with a rotating chevron. */
function Disclosure({
  summary,
  children,
}: {
  summary: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <details className="group">
      <summary className="flex cursor-pointer list-none items-start gap-1 [&::-webkit-details-marker]:hidden">
        <ChevronRight className="mt-0.5 size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-90" />
        <span className="min-w-0">{summary}</span>
      </summary>
      <div className="mt-2 pl-5">{children}</div>
    </details>
  );
}

export function UserDataView({ id }: { id: string }) {
  const { params: pages } = useListParams(USER_DATA_LISTS, parseUserDataParams);
  const query = useQuery(userDataQuery(id, pages));

  if (query.error instanceof ApiError && query.error.status === 404) notFound();

  return (
    <PageBody>
      {query.data ? (
        <UserData data={query.data} pages={pages} />
      ) : query.isError ? (
        <QueryError error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        <div className="grid gap-4">
          <Skeleton className="h-20" />
          <Skeleton className="h-96" />
        </div>
      )}
    </PageBody>
  );
}

function UserData({ data, pages }: { data: UserDataPageData; pages: UserDataPages }) {
  const { header, profile, timeZone } = data;
  const now = Date.parse(data.generatedAt);
  const answers = groupAnswers(data.answers.rows);
  const pager = (list: UserDataList, total: number) => (
    <CardFooterPager>
      <DataTablePagination
        page={pages[list]}
        pageSize={data.pageSize}
        total={total}
        paramKey={list}
      />
    </CardFooterPager>
  );
  const empty = (title: string) => (
    <div className="px-6 pb-6">
      <EmptyState title={title} />
    </div>
  );

  const answerColumns: ColumnDef<AnswerGroup>[] = [
    {
      id: 'step',
      header: 'Step',
      cell: ({ row }) => (
        <span className="text-muted-foreground">{screenInfo(row.original.screenId).step}</span>
      ),
      meta: { className: 'whitespace-nowrap align-top' },
    },
    {
      id: 'question',
      header: 'Question',
      cell: ({ row }) => (
        <span className="grid max-w-xs gap-0.5 whitespace-normal">
          {screenInfo(row.original.screenId).question}
          <SubLine className="font-mono">{row.original.screenId}</SubLine>
        </span>
      ),
      meta: { className: 'align-top' },
    },
    {
      id: 'answer',
      header: 'Answer',
      cell: ({ row }) => {
        const { latest, earlier } = row.original;
        return (
          <span className="grid gap-1.5 whitespace-normal">
            <AnswerCell row={latest} />
            {earlier.length > 0 ? (
              <Disclosure
                summary={
                  <span className="text-xs text-muted-foreground">
                    Changed {earlier.length} time{earlier.length === 1 ? '' : 's'}
                  </span>
                }
              >
                <ul className="grid gap-1.5">
                  {earlier.map((answer) => (
                    <li key={answer.created_at} className="grid gap-0.5">
                      <span className="text-xs text-muted-foreground">
                        {formatDateTime(answer.created_at, timeZone)}
                      </span>
                      <AnswerCell row={answer} />
                    </li>
                  ))}
                </ul>
              </Disclosure>
            ) : null}
          </span>
        );
      },
      meta: { className: 'align-top' },
    },
    {
      id: 'when',
      header: 'When',
      cell: ({ row }) => (
        <span className="text-muted-foreground">
          <Time iso={row.original.latest.created_at} timeZone={timeZone} now={now} />
        </span>
      ),
      meta: { className: 'whitespace-nowrap align-top' },
    },
  ];

  return (
    <>
      <UserHeader
        id={header.id}
        name={header.name}
        email={header.email}
        plan={header.plan}
        onboarded={Boolean(header.onboarding_completed_at)}
        active="data"
      />

      <SectionCard
        id="answers"
        title={`Onboarding answers · ${formatNumber(data.answers.total)}`}
        description={
          header.onboarding_completed_at
            ? `Finished ${formatDateTime(header.onboarding_completed_at, timeZone)} · latest answer per question on this page, in flow order`
            : 'Not finished yet · latest answer per question on this page, in flow order'
        }
        flush
      >
        {data.answers.total === 0 ? (
          empty('No answers recorded')
        ) : (
          <>
            <DataTable
              plain
              columns={answerColumns}
              data={answers}
              getRowId={(group) => group.screenId}
              caption="Onboarding answers"
            />
            {pager('answers', data.answers.total)}
          </>
        )}
      </SectionCard>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <SectionCard
          title="Profile"
          description="The working copy the Letter and moments are written from"
        >
          {profile ? (
            <KeyValues
              items={[
                { label: 'Name', value: profile.name },
                { label: 'Pronoun', value: profile.pronoun },
                {
                  label: 'Goals',
                  value: profile.values?.length ? <Tags items={profile.values} /> : null,
                },
                { label: 'Feeling', value: profile.feeling },
                { label: 'Gets in the way', value: profile.struggle },
                { label: 'Self description', value: profile.self_description },
                { label: 'Dream home', value: profile.dream_home },
                { label: 'Dream city', value: profile.dream_city },
                { label: 'Note', value: profile.free_text_note },
                { label: 'Arrival time', value: profile.arrival_time?.slice(0, 5) ?? null },
                { label: 'Time zone', value: profile.timezone },
              ]}
            />
          ) : (
            <EmptyState title="No profile row" />
          )}
        </SectionCard>

        <div className="grid gap-4">
          <SectionCard
            title="Never include"
            description="Words and topics kept out of everything written"
          >
            {data.neverInclude.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nothing excluded.</p>
            ) : (
              <Tags items={data.neverInclude} tone="danger" />
            )}
          </SectionCard>

          <SectionCard title="Her exact phrases" description="Wording reused verbatim in moments">
            {data.phrases.length === 0 ? (
              <p className="text-sm text-muted-foreground">None saved.</p>
            ) : (
              <ul className="grid gap-1.5 text-sm">
                {data.phrases.map((p, i) => (
                  <li key={`${p.phrase}-${i}`}>
                    <q>{p.phrase}</q>{' '}
                    <span className="text-xs text-muted-foreground">
                      used {formatNumber(p.use_count)}×
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </SectionCard>

          <SectionCard title={`People · ${formatNumber(data.people.length)}`} flush>
            {data.people.length === 0 ? (
              empty('No people added')
            ) : (
              <ListRows>
                {data.people.map((person) => (
                  <ListRow
                    key={person.id}
                    meta={
                      <>
                        {!person.active ? <Badge variant="outline">Removed</Badge> : null}
                        {formatDate(person.created_at, timeZone)}
                      </>
                    }
                  >
                    <strong className="font-medium">{person.name}</strong>
                    {person.descriptor ? <SubLine>{person.descriptor}</SubLine> : null}
                  </ListRow>
                ))}
              </ListRows>
            )}
          </SectionCard>
        </div>
      </div>

      <SectionCard
        id="memories"
        title={`Living memory · ${formatNumber(data.memories.total)}`}
        description="What Aura remembers about her, newest first"
        flush
      >
        {data.memories.total === 0 ? (
          empty('No memories yet')
        ) : (
          <>
            <ListRows>
              {data.memories.rows.map((m) => (
                <ListRow
                  key={m.id}
                  top
                  meta={
                    <>
                      {m.excluded ? <Badge variant="destructive">Excluded</Badge> : null}
                      <span className="whitespace-nowrap">
                        weight {m.emotional_weight} · used {formatNumber(m.use_count)}× ·{' '}
                        {formatDate(m.created_at, timeZone)}
                      </span>
                    </>
                  }
                >
                  {m.content}
                  {m.verbatim && m.verbatim !== m.content ? (
                    <SubLine>
                      Her words: <q>{m.verbatim}</q>
                    </SubLine>
                  ) : null}
                </ListRow>
              ))}
            </ListRows>
            {pager('memories', data.memories.total)}
          </>
        )}
      </SectionCard>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <SectionCard
          id="gratitude"
          title={`Gratitude journal · ${formatNumber(data.gratitude.total)}`}
          description="Newest first"
          flush
        >
          {data.gratitude.total === 0 ? (
            empty('No entries')
          ) : (
            <>
              <ListRows>
                {data.gratitude.rows.map((g) => (
                  <ListRow
                    key={g.id}
                    top
                    meta={<span className="whitespace-nowrap">{g.entry_date}</span>}
                  >
                    {g.entry}
                    {g.prompt_shown ? <SubLine>Prompt: {g.prompt_shown}</SubLine> : null}
                  </ListRow>
                ))}
              </ListRows>
              {pager('gratitude', data.gratitude.total)}
            </>
          )}
        </SectionCard>

        <SectionCard
          id="affirmations"
          title={`Affirmations · ${formatNumber(data.affirmations.total)}`}
          description="Saved first, then the ones she has seen"
          flush
        >
          {data.affirmations.total === 0 ? (
            empty('None seen yet')
          ) : (
            <>
              <ListRows>
                {data.affirmations.rows.map((a) => (
                  <ListRow
                    key={a.id}
                    top
                    meta={
                      <>
                        {a.saved_at ? <Badge>Saved</Badge> : <Badge variant="outline">Seen</Badge>}
                        {a.goal_area ? <span>{a.goal_area}</span> : null}
                      </>
                    }
                  >
                    {a.text}
                    {a.why_line ? <SubLine>{a.why_line}</SubLine> : null}
                  </ListRow>
                ))}
              </ListRows>
              {pager('affirmations', data.affirmations.total)}
            </>
          )}
        </SectionCard>
      </div>

      <SectionCard
        id="moments"
        title={`Moments · ${formatNumber(data.moments.total)}`}
        description="Letters, dailies and manifests written for her, newest first · open one to read it"
        flush
      >
        {data.moments.total === 0 ? (
          empty('No moments')
        ) : (
          <>
            <ListRows>
              {data.moments.rows.map((m) => (
                <ListRow
                  key={m.id}
                  top
                  meta={
                    <>
                      {m.status !== 'ready' ? (
                        <Badge variant={MOMENT_VARIANT[m.status] ?? 'outline'}>{m.status}</Badge>
                      ) : null}
                      {m.favorited_at ? <Badge variant="secondary">Kept</Badge> : null}
                      <span className="whitespace-nowrap">
                        {m.duration_ms ? `${formatDuration(m.duration_ms)} · ` : ''}
                        {formatDate(m.created_at, timeZone)}
                      </span>
                    </>
                  }
                >
                  <Disclosure
                    summary={
                      <span className="grid gap-0.5">
                        <span className="flex flex-wrap items-center gap-1.5">
                          <Badge variant={m.type === 'letter' ? 'default' : 'outline'}>
                            {MOMENT_LABELS[m.type] ?? m.type}
                          </Badge>
                          <strong className="font-medium">
                            {m.title ?? <span className="text-muted-foreground">Untitled</span>}
                          </strong>
                        </span>
                        {m.desire_text ? (
                          <SubLine>
                            She asked for: <q>{m.desire_text}</q>
                          </SubLine>
                        ) : null}
                      </span>
                    }
                  >
                    {m.body ? (
                      <p className="max-w-prose text-sm leading-relaxed whitespace-pre-wrap">
                        {m.body}
                      </p>
                    ) : (
                      <p className="text-sm text-muted-foreground">No text.</p>
                    )}
                  </Disclosure>
                </ListRow>
              ))}
            </ListRows>
            {pager('moments', data.moments.total)}
          </>
        )}
      </SectionCard>
    </>
  );
}
