import type { Metadata } from 'next';
import Link from 'next/link';

import { AutoRefresh, AutoSubmitForm } from '@/components/client';
import { Pagination } from '@/components/pagination';
import { ActionLabel, Card, EmptyState, PageHeader, Time, UserCell } from '@/components/ui';
import { ACTION_KEYS, ACTIONS, type ActionGroup } from '@/lib/activity';
import { requireAdmin } from '@/lib/auth';
import { formatNumber } from '@/lib/format';
import {
  FEED_WINDOW_LABELS,
  FEED_WINDOWS,
  parseFeedParams,
  withParams,
  type FeedParams,
  type RawSearchParams,
} from '@/lib/params';
import { getFeed, type FeedEvent } from '@/lib/queries';

export const metadata: Metadata = { title: 'Activity' };

const GROUP_LABELS: Record<ActionGroup, string> = {
  account: 'Account',
  onboarding: 'Onboarding',
  profile: 'Profile',
  generation: 'Generation',
  listening: 'Listening',
  affirmations: 'Affirmations',
  gratitude: 'Gratitude',
  notifications: 'Notifications',
  billing: 'Billing',
};

function urlParams(params: FeedParams) {
  return {
    window: params.window === '24h' ? undefined : params.window,
    action: params.action === 'all' ? undefined : params.action,
    system: params.includeSystem || undefined,
  };
}

function byDay(events: FeedEvent[], timeZone: string) {
  const fmt = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
  const groups: { day: string; events: FeedEvent[] }[] = [];
  for (const event of events) {
    const day = fmt.format(new Date(event.at));
    const last = groups.at(-1);
    if (last && last.day === day) last.events.push(event);
    else groups.push({ day, events: [event] });
  }
  return groups;
}

export default async function ActivityPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  await requireAdmin();
  const params = parseFeedParams(await searchParams);
  const feed = await getFeed(params);
  const now = Date.parse(feed.generatedAt);

  const groups = (Object.keys(GROUP_LABELS) as ActionGroup[])
    .map((group) => ({
      group,
      keys: ACTION_KEYS.filter(
        (key) => ACTIONS[key].group === group && (params.includeSystem || !ACTIONS[key].system),
      ),
    }))
    .filter((g) => g.keys.length > 0);

  return (
    <>
      <PageHeader
        title="Activity"
        subtitle={`${formatNumber(feed.total)} events from ${formatNumber(feed.users)} ${
          feed.users === 1 ? 'person' : 'people'
        } · ${FEED_WINDOW_LABELS[params.window].toLowerCase()}`}
        actions={<AutoRefresh seconds={30} />}
      />

      <Card flush>
        <AutoSubmitForm action="/activity" className="filters">
          <label className="field">
            <span className="field-label">Window</span>
            <select className="input" name="window" defaultValue={params.window}>
              {FEED_WINDOWS.map((w) => (
                <option key={w} value={w}>
                  {FEED_WINDOW_LABELS[w]}
                </option>
              ))}
            </select>
          </label>
          <label className="field field-grow">
            <span className="field-label">Action</span>
            <select className="input" name="action" defaultValue={params.action}>
              <option value="all">All actions</option>
              {groups.map((g) => (
                <optgroup key={g.group} label={GROUP_LABELS[g.group]}>
                  {g.keys.map((key) => (
                    <option key={key} value={key}>
                      {ACTIONS[key].label}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
          <label className="toggle filters-toggle">
            <input type="checkbox" name="system" value="1" defaultChecked={params.includeSystem} />
            <span>Include system events</span>
          </label>
          <div className="filters-actions">
            <button type="submit" className="button button-primary">
              Apply
            </button>
            {(params.action !== 'all' || params.includeSystem || params.window !== '24h') && (
              <Link href="/activity" className="button button-ghost">
                Reset
              </Link>
            )}
          </div>
        </AutoSubmitForm>

        {feed.rows.length === 0 && feed.total > 0 ? (
          <EmptyState title="This page is past the end of the feed">
            <Link href={`/activity${withParams(urlParams(params), {})}`} className="link">
              Back to the first page
            </Link>
          </EmptyState>
        ) : feed.rows.length === 0 ? (
          <EmptyState title="Nothing happened in this window">
            Widen the window or include system events.
          </EmptyState>
        ) : (
          <div className="feed">
            {byDay(feed.rows, feed.timeZone).map((group) => (
              <section key={group.day} className="feed-day">
                <h2 className="feed-date">{group.day}</h2>
                <ul className="list">
                  {group.events.map((event, i) => (
                    <li
                      key={`${event.user_id}-${event.at}-${event.action}-${i}`}
                      className="list-row"
                    >
                      <span className="feed-who">
                        <span className="feed-time">
                          <Time iso={event.at} timeZone={feed.timeZone} now={now} />
                        </span>
                        <UserCell
                          id={event.user_id}
                          name={event.name}
                          email={event.email}
                          deleted={event.deleted}
                        />
                      </span>
                      <ActionLabel action={event.action} detail={event.detail} />
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}

        <Pagination
          page={params.page}
          pageSize={feed.pageSize}
          total={feed.total}
          basePath="/activity"
          params={urlParams(params)}
        />
      </Card>
    </>
  );
}
