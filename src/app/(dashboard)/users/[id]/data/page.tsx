import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { Pagination } from '@/components/pagination';
import { Avatar, Badge, Card, EmptyState, KeyValues, PlanBadge, Time } from '@/components/ui';
import { requireAdmin } from '@/lib/auth';
import { formatDate, formatDateTime, formatDuration, formatNumber } from '@/lib/format';
import {
  formatAnswer,
  groupAnswers,
  screenInfo,
  type AnswerRow,
  type FormattedAnswer,
} from '@/lib/onboarding';
import {
  isUuid,
  parseUserDataParams,
  type RawSearchParams,
  type UserDataList,
  type UserDataPages,
} from '@/lib/params';
import { getUserData } from '@/lib/queries';

import { UserTabs } from '../user-tabs';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  // No lookup: the title must not leak a name into history or logs.
  const { id } = await params;
  return { title: isUuid(id) ? `Data · ${id.slice(0, 8)}` : 'User data' };
}

const MOMENT_LABELS: Record<string, string> = {
  letter: 'Letter',
  daily: 'Daily',
  ondemand: 'Manifest',
  milestone: 'Milestone',
  winback: 'Win-back',
};

const MOMENT_TONE: Record<string, 'success' | 'danger' | 'neutral' | 'ember'> = {
  ready: 'success',
  failed: 'danger',
  forming: 'ember',
  generating: 'ember',
};

function Answer({ value }: { value: FormattedAnswer }) {
  switch (value.kind) {
    case 'none':
      return <span className="muted">—</span>;
    case 'text':
      return <span className="answer-text">{value.text}</span>;
    case 'chips':
      return (
        <span className="tag-list">
          {value.items.map((item, i) => (
            <span key={`${item}-${i}`} className="tag">
              {item}
            </span>
          ))}
        </span>
      );
    case 'groups':
      return (
        <span className="answer-groups">
          {value.groups.map((group) => (
            <span key={group.label} className="answer-group">
              <span className="muted small">{group.label}</span>
              <span className="tag-list">
                {group.items.map((item, i) => (
                  <span key={`${item}-${i}`} className="tag">
                    {item}
                  </span>
                ))}
              </span>
            </span>
          ))}
        </span>
      );
  }
}

function AnswerCell({ row }: { row: AnswerRow }) {
  return row.skipped ? (
    <Badge>Skipped</Badge>
  ) : (
    <Answer value={formatAnswer(row.screen_id, row.answer)} />
  );
}

/** Every list's current page, minus the defaults, so paging one list keeps the others (#64). */
function pageParams(pages: UserDataPages): Record<string, number | undefined> {
  return Object.fromEntries(
    Object.entries(pages).map(([key, page]) => [key, page === 1 ? undefined : page]),
  );
}

export default async function UserDataPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<RawSearchParams>;
}) {
  await requireAdmin();
  const { id } = await params;
  const pages = parseUserDataParams(await searchParams);
  const data = await getUserData(id, pages);
  if (!data) notFound();

  const { header, profile, timeZone } = data;
  const now = Date.parse(data.generatedAt);
  const answers = groupAnswers(data.answers.rows);
  const pager = (list: UserDataList, total: number) => (
    <Pagination
      page={pages[list]}
      pageSize={data.pageSize}
      total={total}
      basePath={`/users/${header.id}/data`}
      params={pageParams(pages)}
      paramKey={list}
      anchor={list}
    />
  );
  const displayName = header.name?.trim() || header.email || 'No name';

  return (
    <>
      <p className="breadcrumb">
        <Link href="/users" className="link">
          ← All users
        </Link>
      </p>

      <header className="page-header">
        <div>
          <h1 className="page-title">
            <span className="user-title">
              <Avatar name={header.name} email={header.email} size="lg" />
              <span>
                {displayName}
                <span className="user-title-meta">
                  {header.email && <span>{header.email}</span>}
                  <span className="mono">{header.id}</span>
                </span>
              </span>
            </span>
          </h1>
        </div>
        <div className="page-actions">
          <span className="badges">
            <PlanBadge plan={header.plan} />
            {header.onboarding_completed_at ? (
              <Badge tone="success">Onboarded</Badge>
            ) : (
              <Badge>Onboarding in progress</Badge>
            )}
          </span>
        </div>
      </header>

      <UserTabs id={header.id} active="data" />

      <Card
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
          <EmptyState title="No answers recorded" />
        ) : (
          <div className="table-wrap">
            <table className="table answers-table">
              <thead>
                <tr>
                  <th scope="col">Step</th>
                  <th scope="col">Question</th>
                  <th scope="col">Answer</th>
                  <th scope="col">When</th>
                </tr>
              </thead>
              <tbody>
                {answers.map(({ screenId, latest, earlier }) => {
                  const info = screenInfo(screenId);
                  return (
                    <tr key={screenId}>
                      <td className="nowrap muted">{info.step}</td>
                      <td className="answers-question">
                        {info.question}
                        <span className="mono muted small block">{screenId}</span>
                      </td>
                      <td>
                        <AnswerCell row={latest} />
                        {earlier.length > 0 && (
                          <details className="answer-history">
                            <summary>
                              Changed {earlier.length} time{earlier.length === 1 ? '' : 's'}
                            </summary>
                            <ul>
                              {earlier.map((row) => (
                                <li key={row.created_at}>
                                  <span className="muted small">
                                    {formatDateTime(row.created_at, timeZone)}
                                  </span>{' '}
                                  <AnswerCell row={row} />
                                </li>
                              ))}
                            </ul>
                          </details>
                        )}
                      </td>
                      <td className="nowrap muted">
                        <Time iso={latest.created_at} timeZone={timeZone} now={now} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {data.answers.total > 0 && pager('answers', data.answers.total)}
      </Card>

      <div className="grid grid-2">
        <Card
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
                  value: profile.values?.length ? (
                    <span className="tag-list">
                      {profile.values.map((v) => (
                        <span key={v} className="tag">
                          {v}
                        </span>
                      ))}
                    </span>
                  ) : null,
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
        </Card>

        <div className="stack">
          <Card title="Never include" description="Words and topics kept out of everything written">
            {data.neverInclude.length === 0 ? (
              <p className="muted">Nothing excluded.</p>
            ) : (
              <span className="tag-list">
                {data.neverInclude.map((term) => (
                  <span key={term} className="tag tag-danger">
                    {term}
                  </span>
                ))}
              </span>
            )}
          </Card>

          <Card title="Her exact phrases" description="Wording reused verbatim in moments">
            {data.phrases.length === 0 ? (
              <p className="muted">None saved.</p>
            ) : (
              <ul className="quote-list">
                {data.phrases.map((p, i) => (
                  <li key={`${p.phrase}-${i}`}>
                    <q>{p.phrase}</q>{' '}
                    <span className="muted small">used {formatNumber(p.use_count)}×</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card title={`People · ${formatNumber(data.people.length)}`} flush>
            {data.people.length === 0 ? (
              <EmptyState title="No people added" />
            ) : (
              <ul className="list">
                {data.people.map((person) => (
                  <li key={person.id} className="list-row">
                    <span>
                      <strong>{person.name}</strong>
                      {person.descriptor && (
                        <span className="muted small block">{person.descriptor}</span>
                      )}
                    </span>
                    <span className="list-meta">
                      {!person.active && <Badge>Removed</Badge>}{' '}
                      <span className="muted">{formatDate(person.created_at, timeZone)}</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>

      <Card
        id="memories"
        title={`Living memory · ${formatNumber(data.memories.total)}`}
        description="What Aura remembers about her, newest first"
        flush
      >
        {data.memories.total === 0 ? (
          <EmptyState title="No memories yet" />
        ) : (
          <ul className="list">
            {data.memories.rows.map((m) => (
              <li key={m.id} className="list-row list-row-top">
                <span>
                  {m.content}
                  {m.verbatim && m.verbatim !== m.content && (
                    <span className="muted small block">
                      Her words: <q>{m.verbatim}</q>
                    </span>
                  )}
                </span>
                <span className="list-meta">
                  {m.excluded && <Badge tone="danger">Excluded</Badge>}{' '}
                  <span className="muted small nowrap">
                    weight {m.emotional_weight} · used {formatNumber(m.use_count)}× ·{' '}
                    {formatDate(m.created_at, timeZone)}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        )}
        {data.memories.total > 0 && pager('memories', data.memories.total)}
      </Card>

      <div className="grid grid-2">
        <Card
          id="gratitude"
          title={`Gratitude journal · ${formatNumber(data.gratitude.total)}`}
          description="Newest first"
          flush
        >
          {data.gratitude.total === 0 ? (
            <EmptyState title="No entries" />
          ) : (
            <ul className="list">
              {data.gratitude.rows.map((g) => (
                <li key={g.id} className="list-row list-row-top">
                  <span>
                    {g.entry}
                    {g.prompt_shown && (
                      <span className="muted small block">Prompt: {g.prompt_shown}</span>
                    )}
                  </span>
                  <span className="list-meta muted small nowrap">{g.entry_date}</span>
                </li>
              ))}
            </ul>
          )}
          {data.gratitude.total > 0 && pager('gratitude', data.gratitude.total)}
        </Card>

        <Card
          id="affirmations"
          title={`Affirmations · ${formatNumber(data.affirmations.total)}`}
          description="Saved first, then the ones she has seen"
          flush
        >
          {data.affirmations.total === 0 ? (
            <EmptyState title="None seen yet" />
          ) : (
            <ul className="list">
              {data.affirmations.rows.map((a) => (
                <li key={a.id} className="list-row list-row-top">
                  <span>
                    {a.text}
                    {a.why_line && <span className="muted small block">{a.why_line}</span>}
                  </span>
                  <span className="list-meta">
                    {a.saved_at ? <Badge tone="ember">Saved</Badge> : <Badge>Seen</Badge>}{' '}
                    {a.goal_area && <span className="muted small">{a.goal_area}</span>}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {data.affirmations.total > 0 && pager('affirmations', data.affirmations.total)}
        </Card>
      </div>

      <Card
        id="moments"
        title={`Moments · ${formatNumber(data.moments.total)}`}
        description="Letters, dailies and manifests written for her, newest first · open one to read it"
        flush
      >
        {data.moments.total === 0 ? (
          <EmptyState title="No moments" />
        ) : (
          <ul className="list">
            {data.moments.rows.map((m) => (
              <li key={m.id} className="list-row list-row-top">
                <details className="moment">
                  <summary>
                    <Badge tone={m.type === 'letter' ? 'ember' : 'neutral'}>
                      {MOMENT_LABELS[m.type] ?? m.type}
                    </Badge>{' '}
                    <strong>{m.title ?? <span className="muted">Untitled</span>}</strong>
                    {m.desire_text && (
                      <span className="muted small block">
                        She asked for: <q>{m.desire_text}</q>
                      </span>
                    )}
                  </summary>
                  {m.body ? (
                    <p className="moment-body">{m.body}</p>
                  ) : (
                    <p className="muted">No text.</p>
                  )}
                </details>
                <span className="list-meta">
                  {m.status !== 'ready' && (
                    <Badge tone={MOMENT_TONE[m.status] ?? 'neutral'}>{m.status}</Badge>
                  )}{' '}
                  {m.favorited_at && <Badge tone="olive">Kept</Badge>}{' '}
                  <span className="muted small nowrap">
                    {m.duration_ms ? `${formatDuration(m.duration_ms)} · ` : ''}
                    {formatDate(m.created_at, timeZone)}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        )}
        {data.moments.total > 0 && pager('moments', data.moments.total)}
      </Card>
    </>
  );
}
