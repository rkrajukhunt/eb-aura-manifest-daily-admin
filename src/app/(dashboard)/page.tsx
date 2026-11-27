import type { Metadata } from 'next';
import Link from 'next/link';

import { BarList, ColumnChart } from '@/components/charts';
import { AutoRefresh } from '@/components/client';
import {
  ActionLabel,
  Card,
  EmptyState,
  PageHeader,
  PlanBadge,
  StatCard,
  Time,
  UserCell,
} from '@/components/ui';
import { actionInfo } from '@/lib/activity';
import { requireAdmin } from '@/lib/auth';
import { formatDateTime, formatDuration, formatNumber, formatPercent } from '@/lib/format';
import { PLAN_STATUSES } from '@/lib/plan';
import { platformLabel } from '@/lib/devices';
import { formatUsd } from '@/lib/ai-usage';
import {
  getAiCostSummary,
  getDeviceBreakdown,
  getOverview,
  type AiCostSummary,
  type DeviceBreakdown,
} from '@/lib/queries';

export const metadata: Metadata = { title: 'Overview' };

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

export default async function OverviewPage() {
  await requireAdmin();
  const [overview, devices, aiCost] = await Promise.all([
    getOverview(),
    getDeviceBreakdown(),
    getAiCostSummary(),
  ]);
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
      <PageHeader
        title="Overview"
        subtitle={
          <>
            Live from the database · updated {formatDateTime(overview.generatedAt, timeZone)} (
            {timeZone})
          </>
        }
        actions={<AutoRefresh seconds={60} />}
      />

      <div className="stats">
        <StatCard
          label="Active · last 24 hours"
          value={formatNumber(totals.active_24h)}
          hint={`${formatPercent(totals.active_24h, totals.total_users)} of all users`}
          tone="ember"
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
      </div>

      <div className="stats">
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
          tone="gold"
          href="/users?plan=premium"
        />
      </div>

      <div className="grid grid-2">
        <Card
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
        </Card>
        <Card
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
        </Card>
      </div>

      <div className="grid grid-2">
        <Card
          title="Active in the last 24 hours"
          description="Most recent first"
          action={
            <Link href="/users?active=24h" className="link">
              View all {formatNumber(recentUsers.total)} →
            </Link>
          }
          flush
        >
          {recentUsers.rows.length === 0 ? (
            <EmptyState title="Nobody yet today">
              Activity will show up here as it happens.
            </EmptyState>
          ) : (
            <ul className="list">
              {recentUsers.rows.slice(0, 8).map((user) => (
                <li key={user.id} className="list-row">
                  <UserCell
                    id={user.id}
                    name={user.name}
                    email={user.email}
                    anonymous={user.is_anonymous}
                  />
                  <span className="list-meta">
                    {user.last_action && (
                      <ActionLabel action={user.last_action} detail={user.last_action_detail} />
                    )}
                    <span className="muted">
                      <Time iso={user.last_active_at} timeZone={timeZone} now={now} />
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card
          title="What people did"
          description="Last 24 hours · by number of people"
          action={
            <Link href="/activity" className="link">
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
                  <Link href={`/activity?action=${a.action}`} className="link-quiet">
                    {actionInfo(a.action).label}
                  </Link>
                ),
                value: a.users,
                note: `${formatNumber(a.events)} ${a.events === 1 ? 'event' : 'events'}`,
              }))}
            />
          )}
        </Card>
      </div>

      <div className="grid grid-2">
        <Card
          title="Latest activity"
          action={
            <Link href="/activity" className="link">
              See everything →
            </Link>
          }
          flush
        >
          {overview.recent.length === 0 ? (
            <EmptyState title="No activity in the last 24 hours" />
          ) : (
            <ul className="list">
              {overview.recent.map((event, i) => (
                <li key={`${event.user_id}-${event.at}-${event.action}-${i}`} className="list-row">
                  <UserCell
                    id={event.user_id}
                    name={event.name}
                    email={event.email}
                    deleted={event.deleted}
                  />
                  <span className="list-meta">
                    <ActionLabel action={event.action} detail={event.detail} />
                    <span className="muted">
                      <Time iso={event.at} timeZone={timeZone} now={now} />
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <div className="stack">
          <Card title="Plans" description="From the subscription mirror (RevenueCat)">
            <div className="plan-grid">
              {PLAN_STATUSES.map((plan) => (
                <Link key={plan} href={`/users?plan=${plan}`} className="plan-tile">
                  <PlanBadge plan={plan} />
                  <span className="plan-count">{formatNumber(planCount(plan))}</span>
                </Link>
              ))}
            </div>
            <p className="muted small">
              Trial and premium mirror the backend&apos;s own premium check; lapsed had premium
              once. Test is sandbox purchases (App Review, TestFlight, Play testers) and internal
              accounts — they keep premium in the app but are not customers. Revenue lives in
              RevenueCat, which leaves sandbox out.
            </p>
          </Card>

          <Card
            title="Generation pipeline"
            description="Last 24 hours · every job, cron-made included"
            flush
          >
            {overview.jobs24h.length === 0 ? (
              <EmptyState title="No jobs in the last 24 hours" />
            ) : (
              <div className="table-wrap">
                <table className="table table-compact">
                  <thead>
                    <tr>
                      <th scope="col">Artifact</th>
                      <th scope="col" className="num">
                        Jobs
                      </th>
                      <th scope="col" className="num">
                        Failed
                      </th>
                      <th scope="col" className="num">
                        In flight
                      </th>
                      <th scope="col" className="num">
                        p50
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {overview.jobs24h.map((job) => (
                      <tr key={job.artifact}>
                        <td>{ARTIFACT_LABELS[job.artifact] ?? job.artifact}</td>
                        <td className="num">{formatNumber(job.total)}</td>
                        <td className={`num${job.failed > 0 ? ' text-danger' : ''}`}>
                          {formatNumber(job.failed)}
                        </td>
                        <td className="num">{formatNumber(job.in_flight)}</td>
                        <td className="num">{formatDuration(job.p50_ms)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      </div>

      <AiCostCard summary={aiCost} />

      <DevicesCard devices={devices} />

      <p className="footnote">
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
function DevicesCard({ devices }: { devices: DeviceBreakdown | null }) {
  const description = devices
    ? `${formatNumber(devices.users)} signed-in users in the last ${devices.windowDays} days, by their latest install · ${formatNumber(devices.installs)} installs opened, ${formatNumber(devices.installsNeverSignedIn)} never signed in`
    : 'Not recorded on this database yet';
  return (
    <Card
      title="Devices"
      description={description}
      action={
        <Link href="/users?sort=app_version" className="link small">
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
        <div className="grid grid-3">
          <div>
            <p className="field-label">Platform</p>
            <BarList
              unit={['user', 'users']}
              data={devices.platforms.map((row) => ({
                key: row.value ?? 'unknown',
                label: (
                  <Link href={`/users?platform=${row.value ?? ''}`} className="link">
                    {platformLabel(row.value)}
                  </Link>
                ),
                value: row.users,
              }))}
            />
          </div>
          <div>
            <p className="field-label">App version (build)</p>
            <BarList
              unit={['user', 'users']}
              data={devices.appVersions.map((row) => ({
                key: row.value ?? 'unknown',
                label: row.value ?? 'Unknown',
                value: row.users,
              }))}
            />
          </div>
          <div>
            <p className="field-label">OS version</p>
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
    </Card>
  );
}

/** LLM spend at a glance (#37), from llm_usage (#32). UTC days. */
function AiCostCard({ summary }: { summary: AiCostSummary | null }) {
  return (
    <Card
      title="AI cost"
      description="LLM spend from llm_usage · UTC days"
      action={
        <Link href="/ai-usage" className="link small">
          AI usage →
        </Link>
      }
    >
      {!summary ? (
        <EmptyState title="Not tracked on this database yet">
          Migration 20261126010000_llm_usage (#32) hasn&apos;t been applied.
        </EmptyState>
      ) : (
        <div className="stats">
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
            tone="gold"
          />
        </div>
      )}
    </Card>
  );
}
