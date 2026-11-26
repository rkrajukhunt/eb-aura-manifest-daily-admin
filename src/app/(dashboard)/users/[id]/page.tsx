import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { CopyButton } from '@/components/client';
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
import { requireAdmin } from '@/lib/auth';
import {
  deviceFromUserAgent,
  formatDate,
  formatDateTime,
  formatDuration,
  formatNumber,
  formatPercent,
} from '@/lib/format';
import { isUuid } from '@/lib/params';
import { getUser, type TimelineEvent } from '@/lib/queries';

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

export default async function UserPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  const user = await getUser(id);
  if (!user) notFound();

  const { profile, subscription, counts, timeZone } = user;
  const now = Date.parse(user.generatedAt);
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

      <div className="grid grid-detail">
        <Card
          title="Activity timeline"
          description="Newest first · system events (pushes sent, store renewals) are dimmed"
        >
          {user.timeline.length === 0 ? (
            <EmptyState title="No recorded activity" />
          ) : (
            <ol className="timeline">
              {byDay(user.timeline, timeZone).map((group) => (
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
          {user.timeline.length >= 150 && (
            <p className="muted small">Showing the latest 150 events.</p>
          )}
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
                      <span className="mono">{subscription.rc_app_user_id}</span>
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

          <Card title="Signed-in devices" description="Current Supabase sessions" flush>
            {user.sessions.length === 0 ? (
              <EmptyState title="No active sessions">Signed out on every device.</EmptyState>
            ) : (
              <ul className="list">
                {user.sessions.map((session) => (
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
            )}
          </Card>

          <Card title="Recent generation jobs" description="Latest 20, cron-made included" flush>
            {user.jobs.length === 0 ? (
              <EmptyState title="No jobs" />
            ) : (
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
                    {user.jobs.map((job) => (
                      <tr key={job.id} title={job.error ?? undefined}>
                        <td>{job.artifact.replaceAll('_', ' ')}</td>
                        <td>
                          <Badge tone={JOB_TONE[job.status] ?? 'neutral'}>
                            {job.status.replaceAll('_', ' ')}
                          </Badge>
                          {job.attempt > 1 && <span className="muted small"> ×{job.attempt}</span>}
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
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
