import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { CopyButton } from '@/components/client';
import { Pagination } from '@/components/pagination';
import {
  ActionLabel,
  Avatar,
  Badge,
  Card,
  EmptyState,
  KeyValues,
  PageHeader,
  PlanBadge,
  StatCard,
  Time,
} from '@/components/ui';
import { artifactLabel, formatTokens, formatUsd } from '@/lib/ai-usage';
import { requireAdmin } from '@/lib/auth';
import {
  appVersionLabel,
  deviceAt,
  deviceLabel,
  deviceStatus,
  platformLabel,
  STALE_DEVICE_DAYS,
  pushPermissionLabel,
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
  isUuid,
  parseUserDetailParams,
  type RawSearchParams,
  type UserDetailList,
  type UserDetailPages,
} from '@/lib/params';
import { getUser, getUserAiUsage, type TimelineEvent, type UserAiUsage } from '@/lib/queries';

import { SupportCard } from './support-card';
import { UserTabs } from './user-tabs';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  // No lookup here: the title must not leak a name into history or logs.
  const { id } = await params;
  return { title: isUuid(id) ? `User ${id.slice(0, 8)}` : 'User' };
}

const JOB_TONE: Record<string, 'success' | 'danger' | 'neutral' | 'ember'> = {
  succeeded: 'success',
  failed: 'danger',
  qa_failed: 'danger',
  queued: 'neutral',
  running: 'ember',
  retrying: 'ember',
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

/** Every list's current page, minus the defaults, so paging one list keeps the others (#64). */
function pageParams(pages: UserDetailPages): Record<string, number | undefined> {
  return Object.fromEntries(
    Object.entries(pages).map(([key, page]) => [key, page === 1 ? undefined : page]),
  );
}

export default async function UserPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<RawSearchParams>;
}) {
  await requireAdmin();
  const { id } = await params;
  const pages = parseUserDetailParams(await searchParams);
  const [user, ai] = await Promise.all([getUser(id, pages), getUserAiUsage(id)]);
  if (!user) notFound();

  const { profile, subscription, counts, timeZone } = user;
  const now = Date.parse(user.generatedAt);
  // Her most recently seen install: shown next to failed or stuck jobs (#30).
  const latestDevice = user.recentDevices?.[0] ?? null;
  // Device info only exists from its release (#29); flag accounts older than that (#60).
  const devicesStartAfterSignUp =
    user.deviceInfoSince !== null &&
    Date.parse(profile.created_at) < Date.parse(user.deviceInfoSince);
  const pager = (list: UserDetailList, total: number) => (
    <Pagination
      page={pages[list]}
      pageSize={user.pageSize}
      total={total}
      basePath={`/users/${profile.id}`}
      params={pageParams(pages)}
      paramKey={list}
      anchor={list}
    />
  );
  const displayName = profile.name?.trim() || profile.email || 'No name';

  return (
    <>
      <p className="breadcrumb">
        <Link href="/users" className="link">
          ← All users
        </Link>
      </p>

      <PageHeader
        title={
          <span className="user-title">
            <Avatar name={profile.name} email={profile.email} size="lg" />
            <span>
              {displayName}
              <span className="user-title-meta">
                {profile.email && <span>{profile.email}</span>}
                <span className="mono">{profile.id}</span>
                <CopyButton value={profile.id} label="Copy id" />
              </span>
            </span>
          </span>
        }
        actions={
          <span className="badges">
            <PlanBadge plan={profile.plan} />
            {profile.onboarding_completed_at ? (
              <Badge tone="success">Onboarded</Badge>
            ) : (
              <Badge>Onboarding in progress</Badge>
            )}
            {profile.is_anonymous && <Badge tone="olive">Legacy anonymous</Badge>}
          </span>
        }
      />

      <UserTabs id={profile.id} active="overview" />

      <div className="stats">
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
          tone="ember"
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
      </div>

      <SupportCard support={user.support} timeZone={timeZone} now={now} />

      <div className="grid grid-detail">
        <Card
          id="timeline"
          title="Activity timeline"
          description="Newest first · system events (pushes sent, store renewals) are dimmed"
        >
          {user.timeline.rows.length === 0 && user.timeline.total === 0 ? (
            <EmptyState title="No recorded activity" />
          ) : (
            <ol className="timeline">
              {byDay(user.timeline.rows, timeZone).map((group) => (
                <li key={group.day} className="timeline-day">
                  <h3 className="timeline-date">{group.day}</h3>
                  <ul>
                    {group.events.map((event, i) => (
                      <li key={`${event.at}-${event.action}-${i}`} className="timeline-event">
                        <time
                          className="timeline-time"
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
        </Card>

        <div className="stack">
          <Card title="Usage">
            <div className="mini-stats">
              <div>
                <span className="mini-value">{formatNumber(counts.moments_ready)}</span>
                <span className="mini-label">moments</span>
              </div>
              <div>
                <span className="mini-value">{formatNumber(counts.manifests)}</span>
                <span className="mini-label">manifests</span>
              </div>
              <div>
                <span className="mini-value">{formatNumber(counts.gratitude)}</span>
                <span className="mini-label">gratitude</span>
              </div>
              <div>
                <span className="mini-value">{formatNumber(counts.affirmations_revealed)}</span>
                <span className="mini-label">affirmations seen</span>
              </div>
              <div>
                <span className="mini-value">{formatNumber(counts.affirmations_saved)}</span>
                <span className="mini-label">affirmations saved</span>
              </div>
              <div>
                <span className="mini-value">
                  {formatNumber(counts.moments_kept + counts.favorites)}
                </span>
                <span className="mini-label">kept / favorites</span>
              </div>
            </div>
            <KeyValues
              items={[
                {
                  label: 'Letter',
                  value: counts.letters > 0 ? 'Delivered' : <span className="muted">None yet</span>,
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
          </Card>

          <Card title="Subscription">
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
                      <>
                        <code>{subscription.last_event}</code>{' '}
                        <span className="muted">
                          <Time iso={subscription.last_event_at} timeZone={timeZone} now={now} />
                        </span>
                      </>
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
                      <>
                        <span className="mono">{subscription.rc_app_user_id}</span>{' '}
                        <CopyButton value={subscription.rc_app_user_id} label="Copy" />{' '}
                        <a
                          className="link"
                          href={revenueCatCustomerUrl(subscription.rc_app_user_id)}
                          target="_blank"
                          rel="noreferrer"
                        >
                          Open in RevenueCat ↗
                        </a>
                      </>
                    ) : null,
                  },
                ]}
              />
            ) : (
              <EmptyState title="Free — no subscription record" />
            )}
          </Card>

          <Card title="Profile">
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
          </Card>

          <Card title="Notifications">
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
          </Card>

          <Card
            id="devices"
            title="Devices"
            description="Each install of the app, most recently seen first, as the app last reported it (#29)"
            flush
          >
            {devicesStartAfterSignUp && user.deviceInfoSince ? (
              <p className="card-note muted small">
                Device info is recorded from {formatDate(user.deviceInfoSince, timeZone)}, when it
                was released. She signed up on {formatDate(profile.created_at, timeZone)}, so any
                install she used before then isn&apos;t listed.
              </p>
            ) : null}
            {user.devices === null ? (
              <EmptyState title="Device info isn't recorded on this database yet">
                The device-info migration hasn't been applied here.
              </EmptyState>
            ) : user.devices.total === 0 ? (
              <EmptyState title="No device info yet">
                The app records it on its next launch, once she has a build that includes device
                info.
              </EmptyState>
            ) : (
              <>
                <ul className="list">
                  {user.devices.rows.map((device) => (
                    <li key={device.install_id} className="list-row">
                      <span>
                        <strong>{deviceLabel(device)}</strong>{' '}
                        <DeviceStatusBadge
                          status={deviceStatus(device, now)}
                          signedOutAt={device.signed_out_at}
                          timeZone={timeZone}
                          showLatest={(user.devices?.total ?? 0) > 1}
                        />
                        {!device.usage_sharing ? (
                          <Badge
                            tone="neutral"
                            title="Share usage data is off: model, OS and locale are not kept"
                          >
                            sharing off
                          </Badge>
                        ) : null}
                        <span className="muted small block">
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
                        </span>
                        <span className="muted small block">
                          install first seen {formatDate(device.install_first_seen_at, timeZone)} ·
                          her first sign-in on it {formatDate(device.first_seen_at, timeZone)}
                          {device.other_accounts > 0
                            ? ` · ${formatNumber(device.other_accounts)} other account${device.other_accounts === 1 ? '' : 's'} on this install`
                            : ''}{' '}
                          · install <span className="mono">{device.install_id.slice(0, 8)}</span>
                        </span>
                      </span>
                      <span className="list-meta muted">
                        seen <Time iso={device.last_seen_at} timeZone={timeZone} now={now} />
                      </span>
                    </li>
                  ))}
                </ul>
                {pager('devices', user.devices.total)}
              </>
            )}
          </Card>

          <Card
            id="sessions"
            title="Sign-in sessions"
            description="Current Supabase sessions, newest first"
            flush
          >
            {user.sessions.total === 0 ? (
              <EmptyState title="No active sessions">Signed out on every device.</EmptyState>
            ) : (
              <>
                <ul className="list">
                  {user.sessions.rows.map((session) => (
                    <li key={session.id} className="list-row">
                      <span>
                        <strong>{deviceFromUserAgent(session.user_agent)}</strong>
                        <span className="muted small block">
                          since {formatDate(session.created_at, timeZone)}
                        </span>
                      </span>
                      <span className="list-meta muted">
                        seen <Time iso={session.last_seen_at} timeZone={timeZone} now={now} />
                      </span>
                    </li>
                  ))}
                </ul>
                {pager('sessions', user.sessions.total)}
              </>
            )}
          </Card>

          <Card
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
              <EmptyState title="No jobs" />
            ) : (
              <>
                <div className="table-wrap">
                  <table className="table table-compact">
                    <thead>
                      <tr>
                        <th scope="col">Artifact</th>
                        <th scope="col">Status</th>
                        <th scope="col" className="num">
                          Took
                        </th>
                        <th scope="col">When</th>
                      </tr>
                    </thead>
                    <tbody>
                      {user.jobs.rows.map((job) => (
                        <tr key={job.id} id={`job-${job.id}`} title={job.error ?? undefined}>
                          <td>{job.artifact.replaceAll('_', ' ')}</td>
                          <td>
                            <Badge tone={JOB_TONE[job.status] ?? 'neutral'}>
                              {job.status.replaceAll('_', ' ')}
                            </Badge>
                            {job.attempt > 1 && (
                              <span className="muted small"> ×{job.attempt}</span>
                            )}
                            {job.status !== 'succeeded' && user.recentDevices?.length
                              ? (() => {
                                  // The install she was most likely on when the job was made (#30).
                                  const device = deviceAt(user.recentDevices, job.created_at);
                                  return device ? (
                                    <span className="muted small block">
                                      {deviceLabel(device)} · app{' '}
                                      {appVersionLabel(device.app_version, device.app_build)}
                                    </span>
                                  ) : null;
                                })()
                              : null}
                          </td>
                          <td className="num">{formatDuration(job.latency_ms)}</td>
                          <td className="nowrap muted">
                            <Time iso={job.created_at} timeZone={timeZone} now={now} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {pager('jobs', user.jobs.total)}
              </>
            )}
          </Card>
        </div>
      </div>

      <AiUsageCard
        ai={ai}
        jobIds={new Set(user.jobs.rows.map((j) => j.id))}
        timeZone={timeZone}
        now={now}
      />
    </>
  );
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
  return (
    <Card
      title="AI usage"
      description="LLM calls made for her · cost at OpenAI list price · latest 20"
      action={
        <Link href="/ai-usage" className="link small">
          All AI usage →
        </Link>
      }
      flush
    >
      {!ai ? (
        <EmptyState title="Not tracked on this database yet">
          Migration 20261126010000_llm_usage (#32) hasn&apos;t been applied.
        </EmptyState>
      ) : (
        <>
          <div className="card-inline">
            <KeyValues
              items={[
                {
                  label: 'Lifetime',
                  value: `${formatNumber(ai.lifetime.calls)} calls · ${formatTokens(ai.lifetime.tokens)} tokens · ${formatUsd(ai.lifetime.cost)}${ai.lifetime.failed ? ` · ${formatNumber(ai.lifetime.failed)} failed` : ''}`,
                },
                {
                  label: 'Last 30 days',
                  value: `${formatNumber(ai.last30d.calls)} calls · ${formatTokens(ai.last30d.tokens)} tokens · ${formatUsd(ai.last30d.cost)}${ai.last30d.failed ? ` · ${formatNumber(ai.last30d.failed)} failed` : ''}`,
                },
              ]}
            />
          </div>
          {ai.recent.length === 0 ? (
            <EmptyState title="No LLM calls yet" />
          ) : (
            <div className="table-wrap">
              <table className="table table-compact">
                <thead>
                  <tr>
                    <th scope="col">When</th>
                    <th scope="col">Artifact</th>
                    <th scope="col">Model</th>
                    <th scope="col" className="num">
                      Tokens in / out
                    </th>
                    <th scope="col" className="num">
                      Cost
                    </th>
                    <th scope="col" className="num">
                      Took
                    </th>
                    <th scope="col">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {ai.recent.map((call) => (
                    <tr key={call.id}>
                      <td className="nowrap muted">
                        <Time iso={call.at} timeZone={timeZone} now={now} />
                      </td>
                      <td>
                        {call.job_id && jobIds.has(call.job_id) ? (
                          <a
                            href={`#job-${call.job_id}`}
                            className="link-quiet"
                            title="Jump to the job"
                          >
                            {artifactLabel(call.artifact)}
                          </a>
                        ) : (
                          artifactLabel(call.artifact)
                        )}
                        {call.job_id && (
                          <span className="muted small mono block">
                            job {call.job_id.slice(0, 8)}
                          </span>
                        )}
                      </td>
                      <td className="mono small">{call.model}</td>
                      <td className="num nowrap">
                        {formatNumber(call.input_tokens)} / {formatNumber(call.output_tokens)}
                      </td>
                      <td className="num">{formatUsd(call.cost_usd)}</td>
                      <td className="num">{formatDuration(call.latency_ms)}</td>
                      <td>
                        {call.status === 'ok' ? (
                          <Badge tone="success">ok</Badge>
                        ) : (
                          <Badge tone="danger">{call.error_code ?? 'error'}</Badge>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </Card>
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
          tone="success"
          title="The install she was seen on most recently, still signed in. Older installs she reinstalled over or hasn't opened for a while are marked probably uninstalled."
        >
          latest
        </Badge>
      ) : null;
    case 'signed_out':
      return (
        <Badge
          tone="neutral"
          {...(signedOutAt ? { title: formatDateTime(signedOutAt, timeZone) } : {})}
        >
          signed out
        </Badge>
      );
    case 'probably_uninstalled':
      return (
        <Badge
          tone="neutral"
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
