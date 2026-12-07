'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';

import { BarList, ColumnChart } from '@/components/admin/charts';
import { ActionLabel, PlanBadge, Time, UserCell } from '@/components/admin/display';
import { EmptyState } from '@/components/admin/empty-state';
import { PageBody, PageHeader } from '@/components/admin/page-header';
import { QueryError } from '@/components/admin/query-error';
import { RefreshControls } from '@/components/admin/refresh-controls';
import { cardLinkClass, SectionCard } from '@/components/admin/section-card';
import { StatCard, StatGrid } from '@/components/admin/stat-card';
import { DataTable } from '@/components/data-table/data-table';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useLiveRefresh } from '@/hooks/use-live-refresh';
import { actionInfo } from '@/lib/activity';
import { formatUsd } from '@/lib/ai-usage';
import { platformLabel } from '@/lib/devices';
import { formatDateTime, formatDuration, formatNumber, formatPercent } from '@/lib/format';
import {
  INSTALL_APP_LABELS,
  INSTALL_CHANNEL_DESCRIPTIONS,
  INSTALL_CHANNEL_LABELS,
  isInstallApp,
  isInstallChannel,
} from '@/lib/install-source';
import type { OverviewData } from '@/lib/loaders';
import { countryFlag, countryName } from '@/lib/location';
import { isUserSource, USER_SOURCE_LABELS } from '@/lib/user-source';
import { PLAN_STATUSES } from '@/lib/plan';
import { cn } from '@/lib/utils';
import { overviewQuery } from '@/queries/overview';

const REFRESH_SECONDS = 60;

const ARTIFACT_LABELS: Record<string, string> = {
  letter: 'First letter',
  daily: 'Daily moment',
  ondemand: 'Manifest',
  refine: 'Refine',
  affirmation_daily: 'Daily affirmation',
  affirmation_guided: 'Guided affirmation',
  milestone: 'Milestone',
  winback: 'Winback',
};

function hourLabel(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', hourCycle: 'h23' }).format(
    new Date(iso),
  );
}

function dayLabel(day: string, style: 'short' | 'long'): string {
  const date = new Date(`${day}T12:00:00Z`);
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC',
    day: 'numeric',
    ...(style === 'long' ? { month: 'short', weekday: 'short' } : {}),
  }).format(date);
}

export function OverviewView() {
  const query = useQuery(overviewQuery());
  const live = useLiveRefresh(overviewQuery().queryKey, REFRESH_SECONDS);

  return (
    <PageBody>
      <PageHeader
        title="Overview"
        description={
          query.data
            ? `Read from the database ${formatDateTime(query.data.overview.generatedAt, query.data.overview.timeZone)} (${query.data.overview.timeZone})`
            : 'Read from the database'
        }
        actions={
          <RefreshControls
            enabled={live.enabled}
            setEnabled={live.setEnabled}
            seconds={REFRESH_SECONDS}
          />
        }
      />
      {query.data ? (
        <Overview data={query.data} />
      ) : query.isError ? (
        <QueryError error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        <OverviewSkeleton />
      )}
    </PageBody>
  );
}

function OverviewSkeleton() {
  return (
    <div className="grid gap-4">
      <StatGrid>
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-28" />
        ))}
      </StatGrid>
      <div className="grid gap-4 lg:grid-cols-2">
        <Skeleton className="h-72" />
        <Skeleton className="h-72" />
      </div>
    </div>
  );
}

function Overview({ data }: { data: OverviewData }) {
  const { overview, devices, aiCost, installSources, installCountries, userSources, linkClicks } =
    data;
  const { totals, timeZone, recentUsers } = overview;
  const now = Date.parse(overview.generatedAt);

  const rowCount = (plan: string) => overview.plans.find((p) => p.plan === plan)?.users ?? 0;
  const paying = rowCount('premium') + rowCount('trial');
  // Free = everyone else: most free users never get a subscription row at all.
  const planCount = (plan: string) =>
    plan === 'free'
      ? Math.max(0, totals.total_users - paying - rowCount('lapsed'))
      : rowCount(plan);
  const renewOff = overview.plans.reduce((sum, p) => sum + p.renew_off, 0);

  return (
    <>
      <StatGrid>
        <StatCard
          label="Active · last 24 hours"
          value={formatNumber(totals.active_24h)}
          hint={`${formatPercent(totals.active_24h, totals.total_users)} of all users`}
          href="/users?active=24h"
        />
        <StatCard
          label="Active · last hour"
          value={formatNumber(totals.active_1h)}
          hint="Rolling 60 minutes"
          href="/activity?window=1h"
        />
        <StatCard
          label="Active · last 7 days"
          value={formatNumber(totals.active_7d)}
          hint={`DAU/WAU ${formatPercent(totals.active_24h, totals.active_7d)}`}
          href="/users?active=7d"
        />
        <StatCard
          label="Active · last 30 days"
          value={formatNumber(totals.active_30d)}
          hint={`DAU/MAU ${formatPercent(totals.active_24h, totals.active_30d)}`}
          href="/users?active=30d"
        />
      </StatGrid>

      <StatGrid>
        <StatCard
          label="Total users"
          value={formatNumber(totals.total_users)}
          hint={
            totals.anonymous > 0
              ? `${formatNumber(totals.anonymous)} legacy anonymous`
              : 'All signed-in accounts'
          }
          href="/users"
        />
        <StatCard
          label="New sign-ups"
          value={formatNumber(totals.new_24h)}
          hint={`${formatNumber(totals.new_7d)} in the last 7 days`}
          href="/users?sort=newest"
        />
        <StatCard
          label="Finished onboarding"
          value={formatPercent(totals.onboarded, totals.total_users)}
          hint={`${formatNumber(totals.onboarded)} of ${formatNumber(totals.total_users)}`}
          href="/users?onboarding=incomplete"
        />
        <StatCard
          label="Premium + trial"
          value={formatNumber(paying)}
          hint={
            renewOff > 0
              ? `${formatNumber(renewOff)} with auto-renew off`
              : `${formatNumber(planCount('trial'))} on trial`
          }
          href="/users?plan=premium"
        />
      </StatGrid>

      <div className="grid gap-4 lg:grid-cols-2">
        <SectionCard
          title="Active users by hour"
          description={`Last 24 hours · distinct people per hour (${timeZone})`}
        >
          <ColumnChart
            caption="Active users per hour, last 24 hours"
            valueLabel="people"
            data={overview.hourly.map((h, i) => ({
              key: h.hour,
              label: i % 3 === 0 ? hourLabel(h.hour, timeZone) : '',
              title: `${formatDateTime(h.hour, timeZone)} · ${formatNumber(h.events)} events`,
              value: h.users,
              highlight: i === overview.hourly.length - 1,
            }))}
          />
        </SectionCard>
        <SectionCard
          title="Daily active users"
          description={`Last 30 days · with new sign-ups (${timeZone})`}
        >
          <ColumnChart
            caption="Daily active users and sign-ups, last 30 days"
            valueLabel="active"
            secondaryLabel="sign-ups"
            data={overview.daily.map((d, i) => ({
              key: d.day,
              label: i % 5 === 0 || i === overview.daily.length - 1 ? dayLabel(d.day, 'short') : '',
              title: dayLabel(d.day, 'long'),
              value: d.active,
              secondary: d.signups,
              highlight: i === overview.daily.length - 1,
            }))}
          />
        </SectionCard>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <SectionCard
          title="Active in the last 24 hours"
          description="Most recent first"
          action={
            <Link href="/users?active=24h" className={cardLinkClass}>
              View all {formatNumber(recentUsers.total)} →
            </Link>
          }
        >
          {recentUsers.rows.length === 0 ? (
            <EmptyState title="Nobody yet today">
              Activity will show up here as it happens.
            </EmptyState>
          ) : (
            <ul className="divide-y">
              {recentUsers.rows.slice(0, 8).map((user) => (
                <li key={user.id} className="flex items-center justify-between gap-4 py-2">
                  <UserCell
                    id={user.id}
                    name={user.name}
                    email={user.email}
                    anonymous={user.is_anonymous}
                  />
                  <span className="flex shrink-0 flex-col items-end text-right text-sm">
                    {user.last_action ? (
                      <ActionLabel action={user.last_action} detail={user.last_action_detail} />
                    ) : null}
                    <span className="text-xs text-muted-foreground">
                      <Time iso={user.last_active_at} timeZone={timeZone} now={now} />
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>

        <SectionCard
          title="What people did"
          description="Last 24 hours · by number of people"
          action={
            <Link href="/activity" className={cardLinkClass}>
              Activity feed →
            </Link>
          }
        >
          {overview.actions24h.length === 0 ? (
            <EmptyState title="No activity in the last 24 hours" />
          ) : (
            <BarList
              unit={['person', 'people']}
              data={overview.actions24h.map((a) => ({
                key: a.action,
                label: (
                  <Link href={`/activity?action=${a.action}`} className="hover:underline">
                    {actionInfo(a.action).label}
                  </Link>
                ),
                value: a.users,
                note: `${formatNumber(a.events)} ${a.events === 1 ? 'event' : 'events'}`,
              }))}
            />
          )}
        </SectionCard>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <SectionCard
          title="Latest activity"
          action={
            <Link href="/activity" className={cardLinkClass}>
              See everything →
            </Link>
          }
        >
          {overview.recent.length === 0 ? (
            <EmptyState title="No activity in the last 24 hours" />
          ) : (
            <ul className="divide-y">
              {overview.recent.map((event, i) => (
                <li
                  key={`${event.user_id}-${event.at}-${event.action}-${i}`}
                  className="flex items-center justify-between gap-4 py-2"
                >
                  <UserCell
                    id={event.user_id}
                    name={event.name}
                    email={event.email}
                    deleted={event.deleted}
                  />
                  <span className="flex shrink-0 flex-col items-end text-right text-sm">
                    <ActionLabel action={event.action} detail={event.detail} />
                    <span className="text-xs text-muted-foreground">
                      <Time iso={event.at} timeZone={timeZone} now={now} />
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>

        <div className="grid content-start gap-4">
          <SectionCard title="Plans" description="From the subscription mirror (RevenueCat)">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
              {PLAN_STATUSES.map((plan) => (
                <Link
                  key={plan}
                  href={`/users?plan=${plan}`}
                  className="flex flex-col items-start gap-1 rounded-lg border p-3 transition-colors hover:bg-accent"
                >
                  <PlanBadge plan={plan} />
                  <span className="text-lg font-semibold tabular-nums">
                    {formatNumber(planCount(plan))}
                  </span>
                </Link>
              ))}
            </div>
            <p className="mt-3 text-xs text-muted-foreground">
              Trial and premium mirror the backend&apos;s own premium check; lapsed had premium
              once. Test is sandbox purchases (App Review, TestFlight, Play testers) and internal
              accounts — they keep premium in the app but are not customers. Revenue lives in
              RevenueCat, which leaves sandbox out.
            </p>
          </SectionCard>

          <SectionCard
            title="Generation pipeline"
            description="Last 24 hours · every job, cron-made included"
            flush
          >
            <DataTable
              plain
              data={overview.jobs24h}
              getRowId={(row) => row.artifact}
              emptyMessage="No jobs in the last 24 hours"
              columns={[
                {
                  accessorKey: 'artifact',
                  header: 'Artifact',
                  cell: ({ row }) =>
                    ARTIFACT_LABELS[row.original.artifact] ?? row.original.artifact,
                },
                {
                  accessorKey: 'total',
                  header: 'Jobs',
                  meta: { className: 'text-right tabular-nums' },
                  cell: ({ row }) => formatNumber(row.original.total),
                },
                {
                  accessorKey: 'failed',
                  header: 'Failed',
                  meta: { className: 'text-right tabular-nums' },
                  cell: ({ row }) => (
                    <span className={cn(row.original.failed > 0 && 'text-destructive')}>
                      {formatNumber(row.original.failed)}
                    </span>
                  ),
                },
                {
                  accessorKey: 'in_flight',
                  header: 'In flight',
                  meta: { className: 'text-right tabular-nums' },
                  cell: ({ row }) => formatNumber(row.original.in_flight),
                },
                {
                  accessorKey: 'p50_ms',
                  header: 'p50',
                  meta: { className: 'text-right tabular-nums' },
                  cell: ({ row }) => formatDuration(row.original.p50_ms),
                },
              ]}
            />
          </SectionCard>
        </div>
      </div>

      <AiCostCard summary={aiCost} />
      <DevicesCard devices={devices} />
      <UserSourcesCard sources={userSources} />
      <LinkClicksCard clicks={linkClicks} />
      <InstallSourcesCard sources={installSources} />
      <InstallCountriesCard countries={installCountries} />

      <p className="text-xs text-muted-foreground">
        “Active” means the person did something in the app: opened it (session refresh), signed in,
        revealed or saved an affirmation, wrote a gratitude entry, requested a letter or manifest,
        opened a notification, and so on. Pushes sent and store-side renewals do not count. Nothing
        on this dashboard shows what anyone wrote.
      </p>
    </>
  );
}

/**
 * Platform, app build and OS of each user's latest install (#30), so we can see
 * how many are still on an old build before raising the minimum version.
 */
function DevicesCard({ devices }: { devices: OverviewData['devices'] }) {
  const description = devices
    ? `${formatNumber(devices.users)} signed-in users in the last ${devices.windowDays} days, by their latest install · ${formatNumber(devices.installs)} installs opened, ${formatNumber(devices.installsNeverSignedIn)} never signed in`
    : 'Not recorded on this database yet';
  return (
    <SectionCard
      title="Devices"
      description={description}
      action={
        <Link href="/users?sort=app_version" className={cardLinkClass}>
          Oldest builds →
        </Link>
      }
    >
      {!devices ? (
        <EmptyState title="No device data">
          The device-info migration hasn&apos;t been applied to this database.
        </EmptyState>
      ) : devices.users === 0 ? (
        <EmptyState title="No device data yet">
          Builds that record device info fill this in as people open the app.
        </EmptyState>
      ) : (
        <div className="grid gap-6 md:grid-cols-3">
          <div className="grid content-start gap-2">
            <p className="text-sm font-medium">Platform</p>
            <BarList
              unit={['user', 'users']}
              data={devices.platforms.map((row) => ({
                key: row.value ?? 'unknown',
                label: (
                  <Link href={`/users?platform=${row.value ?? ''}`} className="hover:underline">
                    {platformLabel(row.value)}
                  </Link>
                ),
                value: row.users,
              }))}
            />
          </div>
          <div className="grid content-start gap-2">
            <p className="text-sm font-medium">App version (build)</p>
            <BarList unit={['user', 'users']} data={newestBuilds(devices.appVersions, 8)} />
          </div>
          <div className="grid content-start gap-2">
            <p className="text-sm font-medium">OS version</p>
            <BarList
              unit={['user', 'users']}
              data={devices.osVersions.map((row) => ({
                key: row.value ?? 'unknown',
                label: row.value ?? 'Unknown',
                value: row.users,
              }))}
            />
          </div>
        </div>
      )}
    </SectionCard>
  );
}

type InstallSourceRows = NonNullable<OverviewData['installSources']>['rows'];

/** Sums the (channel, app) rows by one of the two, biggest first, "Not recorded" last. */
function sumBy(
  rows: InstallSourceRows,
  key: 'channel' | 'app',
  pick: 'users' | 'recent',
): { key: string | null; users: number }[] {
  const totals = new Map<string | null, number>();
  for (const row of rows) totals.set(row[key], (totals.get(row[key]) ?? 0) + row[pick]);
  return [...totals]
    .filter(([, users]) => users > 0)
    .map(([value, users]) => ({ key: value, users }))
    .sort((a, b) => Number(a.key === null) - Number(b.key === null) || b.users - a.users);
}

const NOT_RECORDED_TITLE =
  'No install referrer: every iOS account, and Android accounts with “Share usage data” off or from before attribution was released';

/**
 * Where accounts installed from (#45): which app (Facebook, Instagram,
 * TikTok, …) and what kind of source (Meta ad, Play Store, referral link).
 * Android only; every iOS account is in "Not recorded".
 */
function InstallSourcesCard({ sources }: { sources: OverviewData['installSources'] }) {
  const [pick, setPick] = useState<'users' | 'recent'>('users');
  const description = sources
    ? `${formatNumber(sources.total)} accounts · Android only: iOS has no per-user install source, so iOS accounts are under “Not recorded”`
    : 'Not recorded on this database yet';
  const rows = sources?.rows ?? [];
  const appBars = sumBy(rows, 'app', pick).map((row) => ({
    key: row.key ?? 'none',
    label: (
      <Link
        href={`/users?app=${row.key ?? 'none'}`}
        className="hover:underline"
        title={row.key === null ? NOT_RECORDED_TITLE : undefined}
      >
        {isInstallApp(row.key) ? INSTALL_APP_LABELS[row.key] : 'Not recorded'}
      </Link>
    ),
    value: row.users,
  }));
  const channelBars = sumBy(rows, 'channel', pick).map((row) => ({
    key: row.key ?? 'none',
    label: (
      <Link
        href={`/users?source=${row.key ?? 'none'}`}
        className="hover:underline"
        title={
          isInstallChannel(row.key) ? INSTALL_CHANNEL_DESCRIPTIONS[row.key] : NOT_RECORDED_TITLE
        }
      >
        {isInstallChannel(row.key) ? INSTALL_CHANNEL_LABELS[row.key] : 'Not recorded'}
      </Link>
    ),
    value: row.users,
  }));
  const tiktokMissing = !rows.some((row) => row.app === 'tiktok');
  return (
    <SectionCard
      title="Install source"
      description={description}
      action={
        <Link href="/ads" className={cardLinkClass}>
          Ads →
        </Link>
      }
    >
      {!sources ? (
        <EmptyState title="No install source data">
          The meta_ads_measurement migration (#45) hasn&apos;t been applied to this database.
        </EmptyState>
      ) : sources.total === 0 ? (
        <EmptyState title="No accounts yet" />
      ) : (
        <div className="grid gap-4">
          <div className="flex gap-1" role="group" aria-label="Accounts shown">
            {(
              [
                ['users', 'All accounts'],
                ['recent', `Signed up in the last ${sources.recentDays} days`],
              ] as const
            ).map(([value, label]) => (
              <Button
                key={value}
                size="sm"
                variant={pick === value ? 'secondary' : 'ghost'}
                aria-pressed={pick === value}
                onClick={() => setPick(value)}
              >
                {label}
              </Button>
            ))}
          </div>
          {appBars.length === 0 ? (
            <p className="text-sm text-muted-foreground">No sign-ups in this window.</p>
          ) : (
            <div className="grid gap-6 md:grid-cols-2">
              <div className="grid content-start gap-2">
                <p className="text-sm font-medium">By app</p>
                <BarList unit={['user', 'users']} data={appBars} />
              </div>
              <div className="grid content-start gap-2">
                <p className="text-sm font-medium">By kind of source</p>
                <BarList unit={['user', 'users']} data={channelBars} />
              </div>
            </div>
          )}
          {tiktokMissing ? (
            <p className="text-xs text-muted-foreground">
              TikTok shows up here only when a TikTok ad&apos;s Play Store link carries{' '}
              <code className="rounded bg-muted px-1 font-mono">utm_source=tiktok</code>: TikTok has
              no install referrer of its own. Facebook and Instagram come from Meta&apos;s install
              referrer.
            </p>
          ) : null}
        </div>
      )}
    </SectionCard>
  );
}

/**
 * Where accounts came from, one answer each: Facebook, Instagram, TikTok, …
 * The install referrer when it names an app (Android), else her answer to
 * "How did you find Aura?" (user-source.ts).
 */
function UserSourcesCard({ sources }: { sources: OverviewData['userSources'] }) {
  const [pick, setPick] = useState<'users' | 'recent'>('users');
  const total = sources.reduce((sum, row) => sum + row.users, 0);
  const bars = sources
    .filter((row) => row[pick] > 0)
    .map((row) => ({
      key: row.source ?? 'none',
      label: (
        <Link
          href={`/users?from=${isUserSource(row.source) ? row.source : 'none'}`}
          className="hover:underline"
          title={
            row.source === null
              ? 'No install referrer: every iOS account, and Android accounts from before it was recorded or with “Share usage data” off'
              : undefined
          }
        >
          {isUserSource(row.source) ? USER_SOURCE_LABELS[row.source] : 'Unknown'}
        </Link>
      ),
      value: row[pick],
    }));
  return (
    <SectionCard
      title="Where users came from"
      description={`${formatNumber(total)} accounts · from the Meta ad or /go/ download link she installed through (Android). iOS passes no link on, so iOS accounts are Unknown here: see Download links for iOS taps`}
    >
      {total === 0 ? (
        <EmptyState title="No accounts yet" />
      ) : (
        <div className="grid gap-4">
          <div className="flex gap-1" role="group" aria-label="Accounts shown">
            {(
              [
                ['users', 'All accounts'],
                ['recent', 'Signed up in the last 30 days'],
              ] as const
            ).map(([value, label]) => (
              <Button
                key={value}
                size="sm"
                variant={pick === value ? 'secondary' : 'ghost'}
                aria-pressed={pick === value}
                onClick={() => setPick(value)}
              >
                {label}
              </Button>
            ))}
          </div>
          {bars.length === 0 ? (
            <p className="text-sm text-muted-foreground">No sign-ups in this window.</p>
          ) : (
            <BarList unit={['user', 'users']} data={bars} />
          )}
        </div>
      )}
    </SectionCard>
  );
}

/** Where the backend (and so /go/) is served; set NEXT_PUBLIC_DOWNLOAD_LINK_BASE. */
const DOWNLOAD_LINK_BASE = (
  process.env.NEXT_PUBLIC_DOWNLOAD_LINK_BASE ?? 'https://tryclawhost.com'
).replace(/\/$/, '');

/**
 * Taps on the `/go/<source>` download links (backend DownloadLinkController),
 * per source and platform, with ready-made links to copy.
 */
function LinkClicksCard({ clicks }: { clicks: OverviewData['linkClicks'] }) {
  return (
    <SectionCard
      title="Download links"
      description="Put a /go/ link in a bio, post or ad: each tap is counted, then the phone goes to its store. An Android install from a link shows that source on the user; on iOS only the taps are known"
    >
      <div className="grid gap-4">
        <div className="grid gap-1">
          {['instagram', 'facebook', 'tiktok', 'youtube'].map((source) => (
            <code key={source} className="w-fit rounded bg-muted px-1.5 py-0.5 font-mono text-xs">
              {`${DOWNLOAD_LINK_BASE}/go/${source}`}
            </code>
          ))}
          <p className="text-xs text-muted-foreground">
            Any lowercase name works (/go/whatsapp, /go/influencer-asha). Add ?c=name to tell
            campaigns apart: /go/instagram?c=dec-sale.
          </p>
        </div>
        {!clicks ? (
          <EmptyState title="Not live on this database yet">
            The link_clicks migration hasn&apos;t been applied, or the backend with /go/ isn&apos;t
            deployed.
          </EmptyState>
        ) : clicks.rows.length === 0 ? (
          <EmptyState title="No taps yet">Share a /go/ link to start counting.</EmptyState>
        ) : (
          <BarList
            unit={['tap', 'taps']}
            data={clicks.rows.map((row) => ({
              key: row.source,
              label: (
                <span
                  title={`Android ${row.android} · iOS ${row.ios} · computer ${row.other} · last ${clicks.recentDays} days ${row.recent}`}
                >
                  {isUserSource(row.source) ? USER_SOURCE_LABELS[row.source] : row.source}
                  <span className="ml-2 text-xs text-muted-foreground">
                    Android {formatNumber(row.android)} · iOS {formatNumber(row.ios)}
                  </span>
                </span>
              ),
              value: row.total,
            }))}
          />
        )}
      </div>
    </SectionCard>
  );
}

const NO_COUNTRY_TITLE =
  'No device timezone yet (an account from before device info was recorded), or one that names no country, such as UTC';

/**
 * Where accounts installed the app: the country of the first install's device
 * timezone (location.ts). iOS and Android alike; no GPS, no IP.
 */
function InstallCountriesCard({ countries }: { countries: OverviewData['installCountries'] }) {
  const [pick, setPick] = useState<'users' | 'recent'>('users');
  const bars = countries.rows
    .filter((row) => row[pick] > 0)
    .map((row) => ({
      key: row.country ?? 'none',
      label: (
        <Link
          href={`/users?country=${row.country ?? 'none'}`}
          className="hover:underline"
          title={row.country === null ? NO_COUNTRY_TITLE : undefined}
        >
          {row.country ? `${countryFlag(row.country)} ${countryName(row.country)}` : 'Unknown'}
        </Link>
      ),
      value: row[pick],
    }))
    .sort((a, b) => Number(a.key === 'none') - Number(b.key === 'none') || b.value - a.value);
  return (
    <SectionCard
      title="Install location"
      description={`${formatNumber(countries.total)} accounts · country from the device timezone at install, iOS and Android`}
    >
      {countries.total === 0 ? (
        <EmptyState title="No accounts yet" />
      ) : (
        <div className="grid gap-4">
          <div className="flex gap-1" role="group" aria-label="Accounts shown">
            {(
              [
                ['users', 'All accounts'],
                ['recent', `Signed up in the last ${countries.recentDays} days`],
              ] as const
            ).map(([value, label]) => (
              <Button
                key={value}
                size="sm"
                variant={pick === value ? 'secondary' : 'ghost'}
                aria-pressed={pick === value}
                onClick={() => setPick(value)}
              >
                {label}
              </Button>
            ))}
          </div>
          {bars.length === 0 ? (
            <p className="text-sm text-muted-foreground">No sign-ups in this window.</p>
          ) : (
            <BarList unit={['user', 'users']} data={bars} />
          )}
        </div>
      )}
    </SectionCard>
  );
}

/** The newest builds first, with everything older folded into one row. */
function newestBuilds(
  rows: { value: string | null; users: number }[],
  keep: number,
): { key: string; label: string; value: number }[] {
  const head = rows.slice(0, keep).map((row) => ({
    key: row.value ?? 'unknown',
    label: row.value ?? 'Unknown',
    value: row.users,
  }));
  const rest = rows.slice(keep);
  if (rest.length === 0) return head;
  const users = rest.reduce((sum, row) => sum + row.users, 0);
  return [...head, { key: 'older', label: `${rest.length} older builds`, value: users }];
}

/** LLM spend at a glance (#37), from llm_usage (#32). UTC days. */
function AiCostCard({ summary }: { summary: OverviewData['aiCost'] }) {
  return (
    <SectionCard
      title="AI cost"
      description="LLM spend from llm_usage · UTC days"
      action={
        <Link href="/ai-usage" className={cardLinkClass}>
          AI usage →
        </Link>
      }
    >
      {!summary ? (
        <EmptyState title="Not tracked on this database yet">
          Migration 20261126010000_llm_usage (#32) hasn&apos;t been applied.
        </EmptyState>
      ) : (
        <StatGrid>
          <StatCard label="Today" value={formatUsd(summary.today)} href="/ai-usage?range=today" />
          <StatCard label="Yesterday" value={formatUsd(summary.yesterday)} />
          <StatCard
            label="Last 7 days"
            value={formatUsd(summary.last7d)}
            hint={`${formatNumber(summary.calls7d)} calls · ${formatNumber(summary.failed7d)} failed`}
            href="/ai-usage"
          />
          <StatCard
            label="Per active user · 7 days"
            value={formatUsd(summary.costPerActiveUser7d)}
            hint={`${formatNumber(summary.activeUsers7d)} customers active`}
          />
        </StatGrid>
      )}
    </SectionCard>
  );
}
