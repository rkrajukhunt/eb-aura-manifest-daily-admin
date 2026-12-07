'use client';

import { useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { ExternalLink } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { CopyButton } from '@/components/admin/copy-button';
import { ActionLabel, KeyValues, PlanBadge, Time } from '@/components/admin/display';
import { EmptyState } from '@/components/admin/empty-state';
import { CardFooterPager, ListRow, ListRows, SubLine } from '@/components/admin/list-rows';
import { PageBody } from '@/components/admin/page-header';
import { QueryError } from '@/components/admin/query-error';
import { cardLinkClass, SectionCard } from '@/components/admin/section-card';
import { StatCard, StatGrid } from '@/components/admin/stat-card';
import { DataTable } from '@/components/data-table/data-table';
import { DataTablePagination } from '@/components/data-table/pagination';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { useListParams } from '@/hooks/use-list-params';
import { artifactLabel, formatTokens, formatUsd } from '@/lib/ai-usage';
import {
  appVersionLabel,
  deviceAt,
  deviceLabel,
  deviceStatus,
  platformLabel,
  pushPermissionLabel,
  STALE_DEVICE_DAYS,
} from '@/lib/devices';
import {
  deviceFromUserAgent,
  formatDate,
  formatDateTime,
  formatDuration,
  formatNumber,
  formatPercent,
} from '@/lib/format';
import {
  adInteractionLabel,
  HEARD_FROM_LABELS,
  INSTALL_APP_LABELS,
  INSTALL_CHANNEL_DESCRIPTIONS,
  INSTALL_CHANNEL_LABELS,
  installSourceLabel,
  isHeardFrom,
  isInstallApp,
  isInstallChannel,
  metaAppLabel,
  noInstallSourceReason,
} from '@/lib/install-source';
import { countryFlag, installLocation } from '@/lib/location';
import { USER_SOURCE_LABELS, userSource } from '@/lib/user-source';
import type { UserPageData } from '@/lib/loaders';
import {
  parseUserDetailParams,
  USER_DETAIL_LISTS,
  type UserDetailList,
  type UserDetailPages,
} from '@/lib/params';
import type { TimelineEvent, UserAiUsage, UserVoiceUsage } from '@/lib/queries';
import { ApiError } from '@/queries/fetch-json';
import { userQuery } from '@/queries/user';

import { SupportCard } from './support-card';
import { MiniStat, UserHeader } from './user-header';

type User = UserPageData['user'];
type Job = User['jobs']['rows'][number];
type AiCall = UserAiUsage['recent'][number];

const JOB_VARIANT: Record<string, 'secondary' | 'destructive' | 'outline' | 'default'> = {
  succeeded: 'secondary',
  failed: 'destructive',
  qa_failed: 'destructive',
  queued: 'outline',
  running: 'default',
  retrying: 'default',
};

/**
 * The Aura project in RevenueCat (docs/setup/revenuecat-dashboard.md). A
 * customer link only: the dashboard asks for its own sign-in.
 */
const REVENUECAT_PROJECT_ID = 'fe73bf71';

function revenueCatCustomerUrl(appUserId: string): string {
  return `https://app.revenuecat.com/customers/${REVENUECAT_PROJECT_ID}/${encodeURIComponent(appUserId)}`;
}

const PROVIDER_LABELS: Record<string, string> = {
  google: 'Google',
  apple: 'Apple',
  email: 'email',
  anonymous: 'anonymous sign-in',
};

const NUDGE_LABELS: Record<string, string> = {
  quiet: 'Quiet',
  once_daily: 'Once a day',
  custom_hours: 'Custom hours',
};

/** Groups the timeline by calendar day in the admin's zone. */
function byDay(events: TimelineEvent[], timeZone: string) {
  const fmt = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  const groups: { day: string; events: TimelineEvent[] }[] = [];
  for (const event of events) {
    const day = fmt.format(new Date(event.at));
    const last = groups.at(-1);
    if (last && last.day === day) last.events.push(event);
    else groups.push({ day, events: [event] });
  }
  return groups;
}

function clockTime(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(iso));
}

export function UserView({ id }: { id: string }) {
  const { params: pages } = useListParams(USER_DETAIL_LISTS, parseUserDetailParams);
  const query = useQuery(userQuery(id, pages));

  if (query.error instanceof ApiError && query.error.status === 404) notFound();

  return (
    <PageBody>
      {query.data ? (
        <UserPage data={query.data} pages={pages} />
      ) : query.isError ? (
        <QueryError error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        <div className="grid gap-4">
          <Skeleton className="h-20" />
          <StatGrid>
            {Array.from({ length: 4 }, (_, i) => (
              <Skeleton key={i} className="h-28" />
            ))}
          </StatGrid>
          <Skeleton className="h-96" />
        </div>
      )}
    </PageBody>
  );
}

function UserPage({ data, pages }: { data: UserPageData; pages: UserDetailPages }) {
  const { user, ai, voice } = data;
  const { profile, subscription, counts, timeZone } = user;
  const now = Date.parse(user.generatedAt);
  // Her most recently seen install: shown next to failed or stuck jobs (#30).
  const latestDevice = user.recentDevices?.[0] ?? null;
  // Device info only exists from its release (#29); flag accounts older than that (#60).
  const devicesStartAfterSignUp =
    user.deviceInfoSince !== null &&
    Date.parse(profile.created_at) < Date.parse(user.deviceInfoSince);
  const pager = (list: UserDetailList, total: number) => (
    <CardFooterPager>
      <DataTablePagination
        page={pages[list]}
        pageSize={user.pageSize}
        total={total}
        paramKey={list}
      />
    </CardFooterPager>
  );

  return (
    <>
      <UserHeader
        id={profile.id}
        name={profile.name}
        email={profile.email}
        plan={profile.plan}
        onboarded={Boolean(profile.onboarding_completed_at)}
        anonymous={profile.is_anonymous}
        active="overview"
        copyId
      />

      <StatGrid>
        <StatCard
          label="Last active"
          value={<Time iso={profile.last_active_at} timeZone={timeZone} now={now} />}
          hint={
            profile.last_action ? (
              <ActionLabel action={profile.last_action} detail={profile.last_action_detail} />
            ) : (
              'No activity recorded'
            )
          }
        />
        <StatCard
          label="Active days · last 30"
          value={`${formatNumber(counts.active_days_30)} / 30`}
          hint={formatPercent(counts.active_days_30, 30)}
        />
        <StatCard
          label="Signed up"
          value={formatDate(profile.created_at, timeZone)}
          hint={<Time iso={profile.created_at} timeZone={timeZone} now={now} />}
        />
        <StatCard
          label="Last sign-in"
          value={<Time iso={profile.last_sign_in_at} timeZone={timeZone} now={now} />}
          hint={
            profile.providers?.length
              ? `via ${profile.providers.map((p) => PROVIDER_LABELS[p] ?? p).join(', ')}`
              : (profile.provider ?? undefined)
          }
        />
      </StatGrid>

      <SupportCard support={user.support} timeZone={timeZone} now={now} />

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <SectionCard
          id="timeline"
          title="Activity timeline"
          description="Newest first · system events (pushes sent, store renewals) are dimmed"
          flush
        >
          {user.timeline.rows.length === 0 && user.timeline.total === 0 ? (
            <div className="px-6 pb-6">
              <EmptyState title="No recorded activity" />
            </div>
          ) : (
            <ol className="grid gap-4 border-t px-6 py-4">
              {byDay(user.timeline.rows, timeZone).map((group) => (
                <li key={group.day} className="grid gap-1.5">
                  <h3 className="text-xs font-medium text-muted-foreground">{group.day}</h3>
                  <ul className="grid gap-1 border-l pl-3">
                    {group.events.map((event, i) => (
                      <li
                        key={`${event.at}-${event.action}-${i}`}
                        className="flex items-baseline gap-3 text-sm"
                      >
                        <time
                          className="w-10 shrink-0 font-mono text-xs text-muted-foreground tabular-nums"
                          dateTime={event.at}
                          title={formatDateTime(event.at, timeZone)}
                        >
                          {clockTime(event.at, timeZone)}
                        </time>
                        <ActionLabel action={event.action} detail={event.detail} />
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ol>
          )}
          {user.timeline.total > 0 && pager('timeline', user.timeline.total)}
        </SectionCard>

        <div className="grid min-w-0 gap-4">
          <SectionCard title="Usage">
            <div className="grid grid-cols-3 gap-4 pb-4">
              <MiniStat value={formatNumber(counts.moments_ready)} label="moments" />
              <MiniStat value={formatNumber(counts.manifests)} label="manifests" />
              <MiniStat value={formatNumber(counts.gratitude)} label="gratitude" />
              <MiniStat
                value={formatNumber(counts.affirmations_revealed)}
                label="affirmations seen"
              />
              <MiniStat
                value={formatNumber(counts.affirmations_saved)}
                label="affirmations saved"
              />
              <MiniStat
                value={formatNumber(counts.moments_kept + counts.favorites)}
                label="kept / favorites"
              />
            </div>
            <KeyValues
              items={[
                {
                  label: 'Letter',
                  value:
                    counts.letters > 0 ? (
                      'Delivered'
                    ) : (
                      <span className="text-muted-foreground">None yet</span>
                    ),
                },
                { label: 'People added', value: formatNumber(counts.people) },
                { label: 'Memories', value: formatNumber(counts.memories) },
                {
                  label: 'Manifest credits',
                  value:
                    counts.manifest_used_latest_week === null
                      ? 'Never used'
                      : `${formatNumber(counts.manifest_used_latest_week)} used in week of ${counts.latest_week_start}`,
                },
              ]}
            />
          </SectionCard>

          <SectionCard title="Subscription">
            {subscription ? (
              <KeyValues
                items={[
                  { label: 'Status', value: <PlanBadge plan={profile.plan} /> },
                  {
                    label: 'Store',
                    value: subscription.is_sandbox
                      ? 'Sandbox — a test purchase (App Review, TestFlight or a Play tester); no money changed hands'
                      : 'Production',
                  },
                  {
                    label: 'Internal',
                    value: subscription.is_internal
                      ? (subscription.internal_note ?? 'Yes — not a customer')
                      : null,
                  },
                  { label: 'Product', value: subscription.product_id },
                  { label: 'Period', value: subscription.period_type },
                  {
                    label: 'Expires',
                    value: subscription.expires_at
                      ? formatDateTime(subscription.expires_at, timeZone)
                      : subscription.entitlement === 'premium'
                        ? 'No expiry recorded'
                        : null,
                  },
                  { label: 'Auto-renew', value: subscription.will_renew ? 'On' : 'Off' },
                  {
                    label: 'Last event',
                    value: subscription.last_event ? (
                      <span className="flex flex-wrap items-center gap-2">
                        <code className="rounded bg-muted px-1 font-mono text-xs">
                          {subscription.last_event}
                        </code>
                        <span className="text-muted-foreground">
                          <Time iso={subscription.last_event_at} timeZone={timeZone} now={now} />
                        </span>
                      </span>
                    ) : null,
                  },
                  {
                    label: 'Lapsed',
                    value: subscription.lapsed_at
                      ? formatDateTime(subscription.lapsed_at, timeZone)
                      : null,
                  },
                  {
                    label: 'RevenueCat id',
                    value: subscription.rc_app_user_id ? (
                      <span className="flex flex-wrap items-center gap-1">
                        <span className="font-mono text-xs break-all">
                          {subscription.rc_app_user_id}
                        </span>
                        <CopyButton value={subscription.rc_app_user_id} />
                        <a
                          className="inline-flex items-center gap-1 text-xs underline-offset-4 hover:underline"
                          href={revenueCatCustomerUrl(subscription.rc_app_user_id)}
                          target="_blank"
                          rel="noreferrer"
                        >
                          Open in RevenueCat
                          <ExternalLink className="size-3" />
                        </a>
                      </span>
                    ) : null,
                  },
                ]}
              />
            ) : (
              <EmptyState title="Free — no subscription record" />
            )}
          </SectionCard>

          <SectionCard title="Profile">
            <KeyValues
              items={[
                { label: 'Pronoun', value: profile.pronoun },
                { label: 'Time zone', value: profile.timezone },
                { label: 'Arrival time', value: profile.arrival_time?.slice(0, 5) ?? null },
                { label: 'Voice', value: profile.voice_id },
                {
                  label: 'Onboarding',
                  value: profile.onboarding_completed_at
                    ? `Finished ${formatDateTime(profile.onboarding_completed_at, timeZone)}`
                    : 'Not finished',
                },
                {
                  label: 'Email confirmed',
                  value: profile.email_confirmed_at
                    ? formatDate(profile.email_confirmed_at, timeZone)
                    : 'No',
                },
              ]}
            />
          </SectionCard>

          <InstallSourceCard
            installSource={user.installSource}
            platform={latestDevice?.platform ?? null}
            installTimezone={user.profile.install_timezone}
            heardFrom={user.profile.heard_from}
            timeZone={timeZone}
          />

          <SectionCard title="Notifications">
            <KeyValues
              items={[
                {
                  label: 'Push',
                  value:
                    counts.push_tokens > 0
                      ? `${formatNumber(counts.push_tokens)} active device${counts.push_tokens === 1 ? '' : 's'}`
                      : 'Not enabled',
                },
                {
                  label: 'Opened',
                  value: `${formatNumber(counts.notifications_opened)} of ${formatNumber(counts.notifications_sent)} (${formatPercent(counts.notifications_opened, counts.notifications_sent)})`,
                },
                {
                  label: 'Arrival',
                  value: user.prefs ? (user.prefs.arrival_enabled ? 'On' : 'Off') : null,
                },
                {
                  label: 'Affirmation nudge',
                  value: user.prefs
                    ? (NUDGE_LABELS[user.prefs.affirmation_nudge] ?? user.prefs.affirmation_nudge)
                    : null,
                },
                {
                  label: 'Softened',
                  value: user.prefs
                    ? user.prefs.softened
                      ? `Yes (${formatNumber(user.prefs.ignored_arrival_count)} ignored)`
                      : 'No'
                    : null,
                },
              ]}
            />
          </SectionCard>

          <SectionCard
            id="devices"
            title="Devices"
            description="Each install of the app, most recently seen first, as the app last reported it (#29)"
            flush
          >
            {devicesStartAfterSignUp && user.deviceInfoSince ? (
              <p className="px-6 pb-3 text-xs text-muted-foreground">
                Device info is recorded from {formatDate(user.deviceInfoSince, timeZone)}, when it
                was released. She signed up on {formatDate(profile.created_at, timeZone)}, so any
                install she used before then isn&apos;t listed.
              </p>
            ) : null}
            {user.devices === null ? (
              <div className="px-6 pb-6">
                <EmptyState title="Device info isn't recorded on this database yet">
                  The device-info migration hasn&apos;t been applied here.
                </EmptyState>
              </div>
            ) : user.devices.total === 0 ? (
              <div className="px-6 pb-6">
                <EmptyState title="No device info yet">
                  The app records it on its next launch, once she has a build that includes device
                  info.
                </EmptyState>
              </div>
            ) : (
              <>
                <ListRows>
                  {user.devices.rows.map((device) => (
                    <ListRow
                      key={device.install_id}
                      top
                      meta={
                        <>
                          seen <Time iso={device.last_seen_at} timeZone={timeZone} now={now} />
                        </>
                      }
                    >
                      <span className="flex flex-wrap items-center gap-1.5">
                        <strong className="font-medium">{deviceLabel(device)}</strong>
                        <DeviceStatusBadge
                          status={deviceStatus(device, now)}
                          signedOutAt={device.signed_out_at}
                          timeZone={timeZone}
                          showLatest={(user.devices?.total ?? 0) > 1}
                        />
                        {!device.usage_sharing ? (
                          <Badge
                            variant="outline"
                            title="Share usage data is off: model, OS and locale are not kept"
                          >
                            sharing off
                          </Badge>
                        ) : null}
                      </span>
                      <SubLine>
                        {[
                          platformLabel(device.platform),
                          device.device_type,
                          `app ${appVersionLabel(device.app_version, device.app_build)}`,
                          device.locale,
                          device.timezone,
                          `push: ${pushPermissionLabel(device.push_permission).toLowerCase()}`,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </SubLine>
                      <SubLine>
                        install first seen {formatDate(device.install_first_seen_at, timeZone)} ·
                        her first sign-in on it {formatDate(device.first_seen_at, timeZone)}
                        {device.other_accounts > 0
                          ? ` · ${formatNumber(device.other_accounts)} other account${device.other_accounts === 1 ? '' : 's'} on this install`
                          : ''}{' '}
                        · install <span className="font-mono">{device.install_id.slice(0, 8)}</span>
                      </SubLine>
                    </ListRow>
                  ))}
                </ListRows>
                {pager('devices', user.devices.total)}
              </>
            )}
          </SectionCard>

          <SectionCard
            id="sessions"
            title="Sign-in sessions"
            description="Current Supabase sessions, newest first"
            flush
          >
            {user.sessions.total === 0 ? (
              <div className="px-6 pb-6">
                <EmptyState title="No active sessions">Signed out on every device.</EmptyState>
              </div>
            ) : (
              <>
                <ListRows>
                  {user.sessions.rows.map((session) => (
                    <ListRow
                      key={session.id}
                      meta={
                        <>
                          seen <Time iso={session.last_seen_at} timeZone={timeZone} now={now} />
                        </>
                      }
                    >
                      <strong className="font-medium">
                        {deviceFromUserAgent(session.user_agent)}
                      </strong>
                      <SubLine>since {formatDate(session.created_at, timeZone)}</SubLine>
                    </ListRow>
                  ))}
                </ListRows>
                {pager('sessions', user.sessions.total)}
              </>
            )}
          </SectionCard>

          <SectionCard
            id="jobs"
            title="Generation jobs"
            description={
              latestDevice
                ? `Newest first, cron-made included · on ${deviceLabel(latestDevice)}, app ${appVersionLabel(latestDevice.app_version, latestDevice.app_build)}`
                : 'Newest first, cron-made included'
            }
            flush
          >
            {user.jobs.total === 0 ? (
              <div className="px-6 pb-6">
                <EmptyState title="No jobs" />
              </div>
            ) : (
              <>
                <DataTable
                  plain
                  columns={jobColumns(user, now)}
                  data={user.jobs.rows}
                  getRowId={(job) => job.id}
                  caption="Generation jobs"
                />
                {pager('jobs', user.jobs.total)}
              </>
            )}
          </SectionCard>
        </div>
      </div>

      <AiUsageCard
        ai={ai}
        jobIds={new Set(user.jobs.rows.map((j) => j.id))}
        timeZone={timeZone}
        now={now}
      />

      <VoiceUsageCard voice={voice} timeZone={timeZone} now={now} />
    </>
  );
}

/**
 * Where she installed from (#45): the channel, then the Meta campaign or the
 * Play referrer's utm fields. Android only; iOS says why there is nothing.
 */
function InstallSourceCard({
  installSource,
  platform,
  installTimezone,
  heardFrom,
  timeZone,
}: {
  installSource: User['installSource'];
  platform: string | null;
  installTimezone: string | null;
  heardFrom: string | null;
  timeZone: string;
}) {
  const row = installSource.row;
  const channel = row && isInstallChannel(row.channel) ? row.channel : null;
  const location = installLocation(installTimezone);
  return (
    <SectionCard
      title="Install source"
      description="Where she installed the app from, as the app reported it once after sign-in (Android only), and the country her phone was in"
    >
      <div className="grid gap-4">
        <KeyValues
          items={[
            {
              label: 'Source',
              value: (() => {
                const found = userSource(installSource.row?.app, heardFrom);
                if (!found) return 'Unknown';
                return (
                  <span className="grid gap-0.5">
                    <span className="font-medium">{USER_SOURCE_LABELS[found.source]}</span>
                    <span className="text-xs text-muted-foreground">
                      {found.basis === 'referrer'
                        ? 'From the install referrer (measured)'
                        : 'From her answer in onboarding'}
                    </span>
                  </span>
                );
              })(),
            },
            {
              label: 'Heard from',
              value: isHeardFrom(heardFrom) ? (
                <span className="grid gap-0.5">
                  <span className="font-medium">{HEARD_FROM_LABELS[heardFrom]}</span>
                  <span className="text-xs text-muted-foreground">
                    Her answer to “How did you find Aura?” in onboarding
                  </span>
                </span>
              ) : (
                (heardFrom ?? 'Not answered')
              ),
            },
            {
              label: 'Location',
              value: location.country ? (
                <span className="grid gap-0.5">
                  <span className="font-medium">
                    {countryFlag(location.country)} {location.countryName}
                    {location.city ? ` · ${location.city} time` : ''}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    Device timezone at install: {location.timezone}. No GPS or IP: the country, not
                    the city she lives in.
                  </span>
                </span>
              ) : (
                (location.timezone ?? 'Unknown: no device timezone recorded')
              ),
            },
          ]}
        />
        {!installSource.tracked ? (
          <EmptyState title="Not tracked on this database yet">
            The meta_ads_measurement migration (#45) hasn&apos;t been applied.
          </EmptyState>
        ) : !row || !channel ? (
          <EmptyState title={installSourceLabel(null, platform)}>
            {noInstallSourceReason(platform)}
          </EmptyState>
        ) : (
          <KeyValues
            items={[
              {
                label: 'App',
                value: isInstallApp(row.app) ? (
                  <span className="font-medium">{INSTALL_APP_LABELS[row.app]}</span>
                ) : null,
              },
              {
                label: 'Source',
                value: (
                  <span className="grid gap-0.5">
                    <span>{INSTALL_CHANNEL_LABELS[channel]}</span>
                    <span className="text-xs text-muted-foreground">
                      {INSTALL_CHANNEL_DESCRIPTIONS[channel]}
                    </span>
                  </span>
                ),
              },
              ...(row.source === 'meta'
                ? [
                    { label: 'Meta app', value: metaAppLabel(row.meta_source_app) },
                    { label: 'Ad interaction', value: adInteractionLabel(row.is_click_through) },
                    {
                      label: 'Campaign',
                      value: row.campaign_name ?? row.campaign_id,
                    },
                    { label: 'Ad set', value: row.adgroup_name ?? row.adgroup_id },
                    {
                      label: 'Ad id',
                      value: row.ad_id ? (
                        <span className="font-mono text-xs break-all">{row.ad_id}</span>
                      ) : null,
                    },
                    { label: 'Objective', value: row.objective },
                    {
                      label: 'Ad touched',
                      value: row.touch_at ? formatDateTime(row.touch_at, timeZone) : null,
                    },
                  ]
                : []),
              ...(Object.keys(row.utm ?? {}).length
                ? [
                    {
                      label: 'Play referrer',
                      value: (
                        <span className="grid gap-0.5">
                          {Object.entries(row.utm).map(([key, value]) => (
                            <span key={key} className="font-mono text-xs break-all">
                              {key}={value}
                            </span>
                          ))}
                        </span>
                      ),
                    },
                  ]
                : []),
              {
                label: 'Recorded',
                value: row.created_at ? formatDateTime(row.created_at, timeZone) : null,
              },
            ]}
          />
        )}
      </div>
    </SectionCard>
  );
}

function jobColumns(user: User, now: number): ColumnDef<Job>[] {
  const { timeZone } = user;
  return [
    {
      id: 'artifact',
      header: 'Artifact',
      cell: ({ row }) => (
        <span id={`job-${row.original.id}`} title={row.original.error ?? undefined}>
          {row.original.artifact.replaceAll('_', ' ')}
        </span>
      ),
    },
    {
      id: 'status',
      header: 'Status',
      cell: ({ row }) => {
        const job = row.original;
        // The install she was most likely on when the job was made (#30).
        const device =
          job.status !== 'succeeded' && user.recentDevices?.length
            ? deviceAt(user.recentDevices, job.created_at)
            : null;
        return (
          <span className="grid gap-0.5" title={job.error ?? undefined}>
            <span className="flex items-center gap-1">
              <Badge variant={JOB_VARIANT[job.status] ?? 'outline'}>
                {job.status.replaceAll('_', ' ')}
              </Badge>
              {job.attempt > 1 ? (
                <span className="text-xs text-muted-foreground">×{job.attempt}</span>
              ) : null}
            </span>
            {device ? (
              <SubLine>
                {deviceLabel(device)} · app {appVersionLabel(device.app_version, device.app_build)}
              </SubLine>
            ) : null}
          </span>
        );
      },
    },
    {
      id: 'took',
      header: 'Took',
      cell: ({ row }) => formatDuration(row.original.latency_ms),
      meta: { className: 'text-right tabular-nums' },
    },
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
  ];
}

/**
 * Her LLM calls (#37), from llm_usage (#32): totals and the latest 20. Only
 * what kind of call it was and what it cost, never the content.
 */
function AiUsageCard({
  ai,
  jobIds,
  timeZone,
  now,
}: {
  ai: UserAiUsage | null;
  jobIds: Set<string>;
  timeZone: string;
  now: number;
}) {
  const columns: ColumnDef<AiCall>[] = [
    {
      id: 'when',
      header: 'When',
      cell: ({ row }) => (
        <span className="text-muted-foreground">
          <Time iso={row.original.at} timeZone={timeZone} now={now} />
        </span>
      ),
      meta: { className: 'whitespace-nowrap' },
    },
    {
      id: 'artifact',
      header: 'Artifact',
      cell: ({ row }) => {
        const call = row.original;
        return (
          <span className="grid">
            {call.job_id && jobIds.has(call.job_id) ? (
              <a href={`#job-${call.job_id}`} className="hover:underline" title="Jump to the job">
                {artifactLabel(call.artifact)}
              </a>
            ) : (
              artifactLabel(call.artifact)
            )}
            {call.job_id ? (
              <SubLine className="font-mono">job {call.job_id.slice(0, 8)}</SubLine>
            ) : null}
          </span>
        );
      },
    },
    {
      id: 'model',
      header: 'Model',
      cell: ({ row }) => <span className="font-mono text-xs">{row.original.model}</span>,
    },
    {
      id: 'tokens',
      header: 'Tokens in / out',
      cell: ({ row }) =>
        `${formatNumber(row.original.input_tokens)} / ${formatNumber(row.original.output_tokens)}`,
      meta: { className: 'text-right tabular-nums whitespace-nowrap' },
    },
    {
      id: 'cost',
      header: 'Cost',
      cell: ({ row }) => formatUsd(row.original.cost_usd),
      meta: { className: 'text-right tabular-nums' },
    },
    {
      id: 'took',
      header: 'Took',
      cell: ({ row }) => formatDuration(row.original.latency_ms),
      meta: { className: 'text-right tabular-nums' },
    },
    {
      id: 'status',
      header: 'Status',
      cell: ({ row }) =>
        row.original.status === 'ok' ? (
          <Badge variant="secondary">ok</Badge>
        ) : (
          <Badge variant="destructive">{row.original.error_code ?? 'error'}</Badge>
        ),
    },
  ];

  const totals = (t: UserAiUsage['lifetime']) =>
    `${formatNumber(t.calls)} calls · ${formatTokens(t.tokens)} tokens · ${formatUsd(t.cost)}${t.failed ? ` · ${formatNumber(t.failed)} failed` : ''}`;

  return (
    <SectionCard
      title="AI usage"
      description="LLM calls made for her · cost at OpenAI list price · latest 20"
      action={
        <Link href="/ai-usage" className={cardLinkClass}>
          All AI usage →
        </Link>
      }
      flush
    >
      {!ai ? (
        <div className="px-6 pb-6">
          <EmptyState title="Not tracked on this database yet">
            Migration 20261126010000_llm_usage (#32) hasn&apos;t been applied.
          </EmptyState>
        </div>
      ) : (
        <>
          <div className="px-6 pb-4">
            <KeyValues
              items={[
                { label: 'Lifetime', value: totals(ai.lifetime) },
                { label: 'Last 30 days', value: totals(ai.last30d) },
              ]}
            />
          </div>
          {ai.recent.length === 0 ? (
            <div className="px-6 pb-6">
              <EmptyState title="No LLM calls yet" />
            </div>
          ) : (
            <DataTable
              plain
              columns={columns}
              data={ai.recent}
              getRowId={(call) => call.id}
              caption="Recent LLM calls"
            />
          )}
        </>
      )}
    </SectionCard>
  );
}

type VoiceCall = UserVoiceUsage['recent'][number];

/**
 * Her text-to-speech calls, from voice_usage: totals and the latest 20. The
 * voice twin of the AI usage card: what was voiced, in which voice, the
 * credits ElevenLabs billed and what that cost. Never the text or the audio.
 */
function VoiceUsageCard({
  voice,
  timeZone,
  now,
}: {
  voice: UserVoiceUsage | null;
  timeZone: string;
  now: number;
}) {
  const columns: ColumnDef<VoiceCall>[] = [
    {
      id: 'when',
      header: 'When',
      cell: ({ row }) => (
        <span className="text-muted-foreground">
          <Time iso={row.original.at} timeZone={timeZone} now={now} />
        </span>
      ),
      meta: { className: 'whitespace-nowrap' },
    },
    {
      id: 'artifact',
      header: 'For',
      cell: ({ row }) => artifactLabel(row.original.artifact),
    },
    {
      id: 'voice',
      header: 'Voice',
      cell: ({ row }) => (
        <span className="grid">
          <span>{row.original.voice_key ?? '—'}</span>
          <SubLine className="font-mono">
            {row.original.provider}
            {row.original.fallback ? ' · fallback' : ''}
          </SubLine>
        </span>
      ),
    },
    {
      id: 'chars',
      header: 'Characters / credits',
      cell: ({ row }) =>
        `${formatNumber(row.original.characters)} / ${row.original.credits === null ? '—' : formatNumber(row.original.credits)}`,
      meta: { className: 'text-right tabular-nums whitespace-nowrap' },
    },
    {
      id: 'cost',
      header: 'Cost',
      cell: ({ row }) => formatUsd(row.original.cost_usd),
      meta: { className: 'text-right tabular-nums' },
    },
    {
      id: 'status',
      header: 'Status',
      cell: ({ row }) =>
        row.original.status === 'ok' ? (
          <Badge variant="secondary">ok</Badge>
        ) : (
          <Badge variant="destructive">{row.original.error_code ?? 'error'}</Badge>
        ),
    },
  ];

  const totals = (t: UserVoiceUsage['lifetime']) =>
    `${formatNumber(t.calls)} calls · ${formatNumber(t.credits || t.characters)} credits · ${formatUsd(t.cost)}${t.failed ? ` · ${formatNumber(t.failed)} failed` : ''}`;

  return (
    <SectionCard
      title="Voice usage"
      description="Text-to-speech made for her · ElevenLabs credits at the plan price · latest 20"
      action={
        <Link href="/costs" className={cardLinkClass}>
          All voice usage →
        </Link>
      }
      flush
    >
      {!voice ? (
        <div className="px-6 pb-6">
          <EmptyState title="Not tracked on this database yet" />
        </div>
      ) : (
        <>
          <div className="px-6 pb-4">
            <KeyValues
              items={[
                { label: 'Lifetime', value: totals(voice.lifetime) },
                { label: 'Last 30 days', value: totals(voice.last30d) },
              ]}
            />
          </div>
          {voice.recent.length === 0 ? (
            <div className="px-6 pb-6">
              <EmptyState title="No voice calls yet" />
            </div>
          ) : (
            <DataTable
              plain
              columns={columns}
              data={voice.recent}
              getRowId={(call) => call.id}
              caption="Recent voice calls"
            />
          )}
        </>
      )}
    </SectionCard>
  );
}

/**
 * Latest (#60) / signed out / probably uninstalled (#55). Uninstalling is never
 * reported, so a reinstall's old row is flagged here rather than shown as a
 * second signed-in phone.
 */
function DeviceStatusBadge({
  status,
  signedOutAt,
  timeZone,
  showLatest,
}: {
  status: ReturnType<typeof deviceStatus>;
  signedOutAt: string | null;
  timeZone: string;
  /** "latest" only means something next to other installs (#60). */
  showLatest: boolean;
}) {
  switch (status.kind) {
    case 'current':
      return showLatest ? (
        <Badge
          variant="secondary"
          title="The install she was seen on most recently, still signed in. Older installs she reinstalled over or hasn't opened for a while are marked probably uninstalled."
        >
          latest
        </Badge>
      ) : null;
    case 'signed_out':
      return (
        <Badge
          variant="outline"
          {...(signedOutAt ? { title: formatDateTime(signedOutAt, timeZone) } : {})}
        >
          signed out
        </Badge>
      );
    case 'probably_uninstalled':
      return (
        <Badge
          variant="outline"
          title={
            status.reason === 'replaced'
              ? 'A newer install on the same phone model replaced it (a reinstall). Uninstalling is never reported, so it still looks signed in.'
              : `Not seen for over ${STALE_DEVICE_DAYS} days. Uninstalled, or the app hasn't been opened since.`
          }
        >
          probably uninstalled
        </Badge>
      );
    default:
      return null;
  }
}
