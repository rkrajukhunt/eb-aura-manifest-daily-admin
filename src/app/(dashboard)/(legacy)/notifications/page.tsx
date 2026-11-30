import type { Metadata } from 'next';
import Link from 'next/link';

import { ColumnChart } from '@/components/charts';
import { Pagination } from '@/components/pagination';
import { Badge, Card, EmptyState, PageHeader, StatCard, Time, UserCell } from '@/components/ui';
import { requireAdmin } from '@/lib/auth';
import { formatNumber, formatPercent } from '@/lib/format';
import {
  lastDays,
  NOTIF_RANGE_LABELS,
  NOTIF_RANGES,
  notificationUrlParams,
  notifKindLabel,
  parseNotificationParams,
  type NotificationParams,
  type RawParams,
} from '@/lib/notifications';
import { withParams } from '@/lib/params';
import { getNotifications } from '@/lib/queries';

export const metadata: Metadata = { title: 'Notifications' };

function href(
  params: NotificationParams,
  changes: Partial<Record<keyof NotificationParams, string | undefined>>,
) {
  return `/notifications${withParams(notificationUrlParams(params), changes)}`;
}

function dayLabel(day: string, style: 'short' | 'long'): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC',
    ...(style === 'long' ? { weekday: 'short' } : {}),
    day: 'numeric',
    month: 'short',
  }).format(new Date(`${day}T12:00:00Z`));
}

export default async function NotificationsPage({
  searchParams,
}: {
  searchParams: Promise<RawParams>;
}) {
  await requireAdmin();
  const params = parseNotificationParams(await searchParams);
  const data = await getNotifications(params);
  const { totals, health, timeZone } = data;
  const now = Date.parse(data.generatedAt);
  const byDay = new Map(data.daily.map((d) => [d.day, d]));
  const days = lastDays(30);
  const unreachable = Math.max(0, health.accounts - health.reachable);

  return (
    <>
      <PageHeader
        title="Notifications"
        subtitle="Pushes we sent and how many were opened. Delivery receipts aren't stored, so a push that never arrived looks the same as one that wasn't opened. Recent sends read low until people have had time to open them."
      />

      <nav className="chips" aria-label="Range">
        {NOTIF_RANGES.map((range) => (
          <Link
            key={range}
            href={href(params, { range: range === '7d' ? undefined : range })}
            className={`chip${params.range === range ? ' chip-active' : ''}`}
            aria-current={params.range === range ? 'true' : undefined}
          >
            {NOTIF_RANGE_LABELS[range]}
          </Link>
        ))}
      </nav>

      <div className="stats">
        <StatCard
          label="Sent"
          value={formatNumber(totals.sent)}
          hint={`to ${formatNumber(totals.users)} people · ${NOTIF_RANGE_LABELS[params.range]}`}
          tone="ember"
        />
        <StatCard
          label="Opened"
          value={formatPercent(totals.opened, totals.sent)}
          hint={`${formatNumber(totals.opened)} of ${formatNumber(totals.sent)}`}
        />
        <StatCard
          label="Can receive push"
          value={formatNumber(health.reachable)}
          hint={`of ${formatNumber(health.accounts)} signed-in accounts`}
        />
        <StatCard
          label="No working push token"
          value={formatNumber(unreachable)}
          hint="Never allowed push, or the app is gone from every device"
          tone={unreachable > 0 ? 'gold' : 'default'}
        />
      </div>

      <div className="grid grid-2">
        <Card title="By kind" description={NOTIF_RANGE_LABELS[params.range]} flush>
          {data.byKind.length === 0 ? (
            <EmptyState title="Nothing sent in this range" />
          ) : (
            <div className="table-wrap">
              <table className="table table-compact">
                <thead>
                  <tr>
                    <th scope="col">Kind</th>
                    <th scope="col" className="num">
                      Sent
                    </th>
                    <th scope="col" className="num">
                      Opened
                    </th>
                    <th scope="col" className="num">
                      People
                    </th>
                    <th scope="col">Last sent</th>
                  </tr>
                </thead>
                <tbody>
                  {data.byKind.map((row) => (
                    <tr key={row.kind}>
                      <td>
                        <Link href={href(params, { kind: row.kind })} className="link-quiet">
                          {notifKindLabel(row.kind)}
                        </Link>
                      </td>
                      <td className="num">{formatNumber(row.sent)}</td>
                      <td className="num">
                        {formatNumber(row.opened)}{' '}
                        <span className="muted small">{formatPercent(row.opened, row.sent)}</span>
                      </td>
                      <td className="num">{formatNumber(row.users)}</td>
                      <td className="nowrap muted">
                        <Time iso={row.last_sent_at} timeZone={timeZone} now={now} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card title="Push tokens" description="Who we can reach right now (all time)">
          <dl className="kv">
            {[
              ['Active tokens', formatNumber(health.active_tokens)],
              [
                'Retired tokens',
                `${formatNumber(health.retired_tokens)} (Expo said the app is gone from that device)`,
              ],
              [
                'Accounts with 2+ active tokens',
                `${formatNumber(health.multi_device)} (several devices, or a stale one still active, #56)`,
              ],
              ['Daily arrival turned off', formatNumber(health.arrival_off)],
            ].map(([label, value]) => (
              <div key={label} className="kv-row">
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        </Card>
      </div>

      <Card title="Sent per day" description="Last 30 days (UTC) · the marker is opens">
        <ColumnChart
          caption="Notifications sent and opened per day, last 30 days"
          valueLabel="sent"
          secondaryLabel="opened"
          data={days.map((day, i) => {
            const d = byDay.get(day);
            return {
              key: day,
              label: i % 5 === 0 || i === days.length - 1 ? dayLabel(day, 'short') : '',
              title: `${dayLabel(day, 'long')} · ${formatNumber(d?.sent ?? 0)} sent, ${formatNumber(d?.opened ?? 0)} opened`,
              value: d?.sent ?? 0,
              secondary: d?.opened ?? 0,
              highlight: i === days.length - 1,
            };
          })}
        />
      </Card>

      <nav className="chips" aria-label="Kind">
        <Link
          href={href(params, { kind: undefined })}
          className={`chip${params.kind === 'all' ? ' chip-active' : ''}`}
          aria-current={params.kind === 'all' ? 'true' : undefined}
        >
          Every kind
        </Link>
        {data.byKind.map((row) => (
          <Link
            key={row.kind}
            href={href(params, { kind: row.kind })}
            className={`chip${params.kind === row.kind ? ' chip-active' : ''}`}
            aria-current={params.kind === row.kind ? 'true' : undefined}
          >
            {notifKindLabel(row.kind)}
          </Link>
        ))}
      </nav>

      <Card
        title={params.kind === 'all' ? 'Recent sends' : notifKindLabel(params.kind)}
        description={`${NOTIF_RANGE_LABELS[params.range]} · newest first`}
        flush
      >
        {data.total === 0 ? (
          <EmptyState title="Nothing sent" />
        ) : (
          <>
            <div className="table-wrap">
              <table className="table table-compact">
                <thead>
                  <tr>
                    <th scope="col">Sent</th>
                    <th scope="col">User</th>
                    <th scope="col">Kind</th>
                    <th scope="col">Opened</th>
                  </tr>
                </thead>
                <tbody>
                  {data.rows.map((row) => (
                    <tr key={row.id}>
                      <td className="nowrap muted">
                        <Time iso={row.sent_at} timeZone={timeZone} now={now} />
                      </td>
                      <td>
                        {row.email || row.name ? (
                          <UserCell id={row.user_id} name={row.name} email={row.email} />
                        ) : (
                          <span className="mono muted small">{row.user_id.slice(0, 8)}</span>
                        )}
                      </td>
                      <td>{notifKindLabel(row.kind)}</td>
                      <td className="nowrap">
                        {row.opened_at ? (
                          <Badge tone="success">
                            opened <Time iso={row.opened_at} timeZone={timeZone} now={now} />
                          </Badge>
                        ) : (
                          <span className="muted">not opened</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination
              page={params.page}
              pageSize={data.pageSize}
              total={data.total}
              basePath="/notifications"
              params={notificationUrlParams(params)}
            />
          </>
        )}
      </Card>
    </>
  );
}
