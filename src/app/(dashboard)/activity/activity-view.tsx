'use client';

import { useQuery } from '@tanstack/react-query';
import { X } from 'lucide-react';

import { ActionLabel, Time, UserCell } from '@/components/admin/display';
import { EmptyState } from '@/components/admin/empty-state';
import { FilterBar, FilterSelect, FilterSwitch } from '@/components/admin/filters';
import { CardFooterPager } from '@/components/admin/list-rows';
import { PageBody, PageHeader } from '@/components/admin/page-header';
import { QueryError } from '@/components/admin/query-error';
import { RefreshControls } from '@/components/admin/refresh-controls';
import { DataTablePagination } from '@/components/data-table/pagination';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { unlessDefault, useListParams } from '@/hooks/use-list-params';
import { useLiveRefresh } from '@/hooks/use-live-refresh';
import { ACTION_KEYS, ACTIONS, type ActionGroup, type ActionKey } from '@/lib/activity';
import { formatNumber } from '@/lib/format';
import { FEED_WINDOW_LABELS, FEED_WINDOWS, parseFeedParams } from '@/lib/params';
import type { Feed, FeedEvent } from '@/lib/queries';
import { activityQuery } from '@/queries/activity';

const KEYS = ['window', 'action', 'system', 'page'] as const;
const REFRESH_SECONDS = 30;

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

export function ActivityView() {
  const { params, update } = useListParams(KEYS, parseFeedParams);
  const query = useQuery(activityQuery(params));
  const live = useLiveRefresh(['activity'], REFRESH_SECONDS);
  const feed = query.data;
  const filtered = params.action !== 'all' || params.includeSystem || params.window !== '24h';

  const actionOptions: { value: ActionKey | 'all'; label: string; group?: string }[] = [
    { value: 'all', label: 'All actions' },
    ...(Object.keys(GROUP_LABELS) as ActionGroup[]).flatMap((group) =>
      ACTION_KEYS.filter(
        (key) => ACTIONS[key].group === group && (params.includeSystem || !ACTIONS[key].system),
      ).map((key) => ({ value: key, label: ACTIONS[key].label, group: GROUP_LABELS[group] })),
    ),
  ];

  return (
    <PageBody>
      <PageHeader
        title="Activity"
        description={
          feed
            ? `${formatNumber(feed.total)} events from ${formatNumber(feed.users)} ${
                feed.users === 1 ? 'person' : 'people'
              } · ${FEED_WINDOW_LABELS[params.window].toLowerCase()}`
            : 'What people did in the app'
        }
        actions={
          <RefreshControls
            enabled={live.enabled}
            setEnabled={live.setEnabled}
            seconds={REFRESH_SECONDS}
          />
        }
      />

      <FilterBar>
        <FilterSelect
          label="Window"
          value={params.window}
          options={FEED_WINDOWS.map((w) => ({ value: w, label: FEED_WINDOW_LABELS[w] }))}
          onChange={(value) => update({ window: unlessDefault(value, '24h') })}
        />
        <FilterSelect
          label="Action"
          value={params.action}
          options={actionOptions}
          onChange={(value) => update({ action: unlessDefault(value, 'all') })}
          className="min-w-52"
        />
        <FilterSwitch
          id="activity-system"
          label="Include system events"
          checked={params.includeSystem}
          onChange={(on) =>
            update({
              system: on ? '1' : null,
              // A system-only action can't stay selected once system events are hidden.
              ...(!on && params.action !== 'all' && ACTIONS[params.action].system
                ? { action: null }
                : {}),
            })
          }
        />
        {filtered ? (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => update({ window: null, action: null, system: null })}
          >
            <X />
            Reset
          </Button>
        ) : null}
      </FilterBar>

      {feed ? (
        <FeedList feed={feed} page={params.page} dimmed={query.isPlaceholderData} />
      ) : query.isError ? (
        <QueryError error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        <Card className="gap-2 p-4">
          {Array.from({ length: 10 }, (_, i) => (
            <Skeleton key={i} className="h-10" />
          ))}
        </Card>
      )}
    </PageBody>
  );
}

function FeedList({ feed, page, dimmed }: { feed: Feed; page: number; dimmed: boolean }) {
  const now = Date.parse(feed.generatedAt);
  return (
    <Card className={dimmed ? 'gap-0 py-0 opacity-60 transition-opacity' : 'gap-0 py-0'}>
      {feed.rows.length === 0 ? (
        <div className="p-6">
          <EmptyState
            title={
              feed.total > 0
                ? 'This page is past the end of the feed'
                : 'Nothing happened in this window'
            }
          >
            {feed.total > 0 ? null : 'Widen the window or include system events.'}
          </EmptyState>
        </div>
      ) : (
        byDay(feed.rows, feed.timeZone).map((group) => (
          <section key={group.day}>
            <h2 className="sticky top-0 z-10 border-b bg-muted/60 px-6 py-2 text-xs font-medium text-muted-foreground backdrop-blur">
              {group.day}
            </h2>
            <ul className="divide-y">
              {group.events.map((event, i) => (
                <li
                  key={`${event.user_id}-${event.at}-${event.action}-${i}`}
                  className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-6 py-2.5 text-sm"
                >
                  <span className="flex min-w-0 items-center gap-4">
                    <span className="w-16 shrink-0 text-xs text-muted-foreground tabular-nums">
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
        ))
      )}
      <CardFooterPager>
        <DataTablePagination page={page} pageSize={feed.pageSize} total={feed.total} />
      </CardFooterPager>
    </Card>
  );
}
