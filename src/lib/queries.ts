import 'server-only';

import { activityUnionSql, SYSTEM_ACTION_KEYS } from './activity';
import type { AiUsageParams, DailyArtifactCost, DailyTokens } from './ai-usage';
import type { AppConfigRow, Platform } from './app-config';
import { cachedQuery, hasCachedQuery } from './cache';
import { topWithOther, versionArraySql } from './devices';
import { readOnly, readOnlyWeb, tableExists } from './db';
import { installAppSql, installChannelSql } from './install-source';
import { countryFromTimezone, timezonesForCountry } from './location';
import { TIMEZONE_COUNTRY } from './timezone-countries';
import type { TicketStatus } from './support';
import { userSourceSql } from './user-source';
import {
  isUuid,
  likePattern,
  PAGE_SIZE,
  pageOffset,
  parseFeedParams,
  parseUserListParams,
  WINDOW_HOURS,
  type FeedParams,
  type SupportParams,
  type UserDataPages,
  type UserDetailPages,
  type UserListParams,
} from './params';
import { PLAN_SQL, type PlanStatus } from './plan';
import type { UserCostStats } from './pricing';
import { PERIOD_COUNT, type Period, type ProfitRow } from './profit';
import { describeChange, type AppSwitchesRow } from './switches';
import { COST_RANGE_DAYS, type CostRange } from './costs';
import { QUALITY_RANGE_DAYS, type QualityRange } from './quality';
import { RATING_RANGE_DAYS, type RatingRange } from './ratings';
import { FEEDBACK_LIMIT, FEEDBACK_RANGE_DAYS, type FeedbackRange } from './feedback';
import {
  LOW_FEELINGS,
  STRUGGLE_RANGE_DAYS,
  TREND_WEEKS,
  type AnswerCount,
  type MatrixCell,
  type StruggleQuestion,
  type StruggleRange,
  type WeekCount,
} from './struggles';
import { FUNNEL_RANGE_DAYS, type FunnelRange } from './funnel';
import { screenRank } from './onboarding';
import type { MessageAudience } from './messages';
import { NOTIF_RANGE_DAYS, type NotificationParams } from './notifications';
import {
  SEGMENT_ORDER_SQL,
  SEGMENT_SQL,
  SUB_SEGMENTS,
  type SubscriptionParams,
  type SubSegment,
} from './subscriptions';
import { JOB_FILTER_SQL, JOB_RANGE_HOURS, type JobParams } from './jobs';

/**
 * Every query the dashboard reads with. All read-only (see db.ts — the one
 * write, to app_config, lives there too); every value
 * travels as a bind parameter — the only things interpolated into SQL are
 * fixed fragments from this file and activity.ts.
 */

const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();

const SYSTEM_ACTIONS_SQL = SYSTEM_ACTION_KEYS.map((k) => `'${k}'`).join(', ');

function toIso(value: string): string;
function toIso(value: string | null | undefined): string | null;
function toIso(value: string | null | undefined): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toISOString();
}

// ---------------------------------------------------------------------------
// Overview
// ---------------------------------------------------------------------------

export interface OverviewTotals {
  total_users: number;
  new_24h: number;
  new_7d: number;
  active_1h: number;
  active_24h: number;
  active_7d: number;
  active_30d: number;
  onboarded: number;
  anonymous: number;
}

export interface PlanCount {
  plan: PlanStatus;
  users: number;
  renew_off: number;
}

export interface HourBucket {
  hour: string;
  users: number;
  events: number;
}

export interface DayBucket {
  day: string;
  active: number;
  signups: number;
}

export interface ActionCount {
  action: string;
  events: number;
  users: number;
}

export interface JobHealth {
  artifact: string;
  total: number;
  succeeded: number;
  failed: number;
  in_flight: number;
  p50_ms: number | null;
}

export interface FeedEvent {
  user_id: string;
  at: string;
  action: string;
  detail: string | null;
  email: string | null;
  name: string | null;
  deleted: boolean;
}

export interface Overview {
  timeZone: string;
  generatedAt: string;
  totals: OverviewTotals;
  plans: PlanCount[];
  hourly: HourBucket[];
  daily: DayBucket[];
  actions24h: ActionCount[];
  jobs24h: JobHealth[];
  recent: FeedEvent[];
  recentUsers: {
    rows: UserRow[];
    total: number;
  };
}

const USER_ACTIVITY_SINCE_1 = activityUnionSql({ sinceParam: 1, includeSystem: false });

export async function getOverview(): Promise<Overview> {
  const result = await cachedQuery('overview', () =>
    readOnly(async (query, { timeZone }) => {
      const since30d = hoursAgo(WINDOW_HOURS['30d'] + 24);
      const since24h = hoursAgo(WINDOW_HOURS['24h']);

      // Single-snapshot CTE: scans the 30-day activity union once and returns
      // every overview widget in one database round-trip.
      const [row] = await query<{
        totals: OverviewTotals | null;
        plans: PlanCount[];
        hourly: HourBucket[];
        daily: DayBucket[];
        actions24h: ActionCount[];
        jobs24h: JobHealth[];
        recent: FeedEvent[];
        recent_users: UserRow[];
      }>(
        `with act30 as materialized (
         select a.user_id, a.at, a.action, a.detail
         from (${USER_ACTIVITY_SINCE_1}) a
       ),
       act_users as (
         select a.user_id, a.at
         from act30 a
         join auth.users u on u.id = a.user_id
       ),
       act24 as materialized (
         select a.user_id, a.at, a.action, a.detail
         from act30 a
         where a.at >= $2::timestamptz
       ),
       totals as (
         select
           (select count(*) from auth.users)::int as total_users,
           (select count(*) from auth.users where created_at >= now() - interval '24 hours')::int as new_24h,
           (select count(*) from auth.users where created_at >= now() - interval '7 days')::int as new_7d,
           (select count(distinct user_id) from act_users where at >= now() - interval '1 hour')::int as active_1h,
           (select count(distinct user_id) from act_users where at >= now() - interval '24 hours')::int as active_24h,
           (select count(distinct user_id) from act_users where at >= now() - interval '7 days')::int as active_7d,
           (select count(distinct user_id) from act_users where at >= now() - interval '30 days')::int as active_30d,
           (select count(*) from public.profiles p join auth.users u on u.id = p.user_id
              where p.onboarding_completed_at is not null)::int as onboarded,
           (select count(*) from auth.users where is_anonymous)::int as anonymous
       ),
       plans as (
         select x.plan, count(*)::int as users,
                count(*) filter (where x.will_renew = false and x.plan in ('premium', 'trial'))::int as renew_off
         from (
           select ${PLAN_SQL} as plan, s.will_renew
           from public.subscription_state s
           join auth.users u on u.id = s.user_id
         ) x
         group by x.plan
       ),
       hours as (
         select (gs at time zone $3::text) as h
         from generate_series(
           date_trunc('hour', now() at time zone $3::text) - interval '23 hours',
           date_trunc('hour', now() at time zone $3::text),
           interval '1 hour'
         ) gs
       ),
       hourly as (
         select hours.h as hour,
                count(distinct act24.user_id)::int as users,
                count(act24.user_id)::int as events
         from hours
         left join act24 on act24.at >= hours.h and act24.at < hours.h + interval '1 hour'
         group by hours.h
       ),
       days as (
         select gs::date as d
         from generate_series(
           ((now() at time zone $3::text)::date - 29)::timestamp,
           ((now() at time zone $3::text)::date)::timestamp,
           interval '1 day'
         ) gs
       ),
       active_days as (
         select (act30.at at time zone $3::text)::date as d, count(distinct act30.user_id)::int as active
         from act30 group by 1
       ),
       signup_days as (
         select (u.created_at at time zone $3::text)::date as d, count(*)::int as signups
         from auth.users u where u.created_at >= $1::timestamptz group by 1
       ),
       daily as (
         select to_char(days.d, 'YYYY-MM-DD') as day,
                coalesce(ad.active, 0) as active,
                coalesce(sd.signups, 0) as signups
         from days
         left join active_days ad on ad.d = days.d
         left join signup_days sd on sd.d = days.d
       ),
       actions24h as (
         select a.action, count(*)::int as events, count(distinct a.user_id)::int as users
         from act24 a
         group by a.action
       ),
       jobs24h as (
         select j.artifact::text as artifact,
                count(*)::int as total,
                count(*) filter (where j.status = 'succeeded')::int as succeeded,
                count(*) filter (where j.status = 'failed')::int as failed,
                count(*) filter (where j.status in ('queued', 'running', 'retrying', 'qa_failed'))::int as in_flight,
                (percentile_cont(0.5) within group (order by j.latency_ms)
                   filter (where j.status = 'succeeded'))::int as p50_ms
         from public.generation_jobs j
         where j.created_at >= $2::timestamptz
         group by j.artifact
       ),
       recent as (
         select a.user_id, a.at, a.action, a.detail,
                u.email::text as email, p.name, (u.id is null) as deleted
         from act24 a
         left join auth.users u on u.id = a.user_id
         left join public.profiles p on p.user_id = a.user_id
         order by a.at desc, a.action
         limit 12
       ),
       recent_users as (
         select u.id, u.email::text as email, p.name, u.created_at, u.last_sign_in_at,
                u.raw_app_meta_data ->> 'provider' as provider,
                coalesce(u.is_anonymous, false) as is_anonymous,
                p.onboarding_completed_at, p.timezone,
                ${PLAN_SQL} as plan, s.will_renew, s.product_id,
                le.at as last_active_at, le.action as last_action, le.detail as last_action_detail
         from (
           select distinct on (a.user_id) a.user_id, a.at, a.action, a.detail
           from act24 a
           order by a.user_id, a.at desc
         ) le
         join auth.users u on u.id = le.user_id
         left join public.profiles p on p.user_id = u.id
         left join public.subscription_state s on s.user_id = u.id
         order by le.at desc, u.created_at desc
         limit 8
       )
       select
         (select row_to_json(totals) from totals) as totals,
         (select coalesce(jsonb_agg(plans), '[]'::jsonb) from plans) as plans,
         (select coalesce(jsonb_agg(hourly order by hourly.hour), '[]'::jsonb) from hourly) as hourly,
         (select coalesce(jsonb_agg(daily order by daily.day), '[]'::jsonb) from daily) as daily,
         (select coalesce(jsonb_agg(actions24h order by actions24h.users desc, actions24h.events desc), '[]'::jsonb) from actions24h) as actions24h,
         (select coalesce(jsonb_agg(jobs24h order by jobs24h.total desc), '[]'::jsonb) from jobs24h) as jobs24h,
         (select coalesce(jsonb_agg(recent order by recent.at desc, recent.action), '[]'::jsonb) from recent) as recent,
         (select coalesce(jsonb_agg(recent_users order by recent_users.last_active_at desc, recent_users.created_at desc), '[]'::jsonb) from recent_users) as recent_users`,
        [since30d, since24h, timeZone],
      );

      const totals = row?.totals ?? emptyTotals();
      return {
        timeZone,
        generatedAt: new Date().toISOString(),
        totals,
        plans: row?.plans ?? [],
        hourly: (row?.hourly ?? []).map((h) => ({ ...h, hour: toIso(h.hour) })),
        daily: row?.daily ?? [],
        actions24h: row?.actions24h ?? [],
        jobs24h: row?.jobs24h ?? [],
        recent: (row?.recent ?? []).map((e) => ({ ...e, at: toIso(e.at) })),
        recentUsers: {
          rows: (row?.recent_users ?? []).map(normalizeUserRow),
          total: totals.active_24h,
        },
      };
    }),
  );
  warmDashboardDefaults();
  return result;
}

declare global {
  var __auraAdminWarming: boolean | undefined;
}

/**
 * Quietly pre-warms default tab queries one-by-one after Overview loads so
 * clicking Users, Activity, or App versions renders immediately.
 */
function warmDashboardDefaults(): void {
  if (globalThis.__auraAdminWarming) return;
  const usersParams = parseUserListParams({});
  const feedParams = parseFeedParams({});

  const tasks: { key: string; run: () => Promise<unknown> }[] = [
    { key: `users:${JSON.stringify(usersParams)}`, run: () => listUsers(usersParams) },
    { key: `feed:${JSON.stringify(feedParams)}`, run: () => getFeed(feedParams) },
    { key: 'app-config', run: () => getAppConfigs() },
  ].filter((t) => !hasCachedQuery(t.key));

  if (tasks.length === 0) return;
  globalThis.__auraAdminWarming = true;
  void (async () => {
    try {
      for (const task of tasks) {
        await task.run().catch(() => undefined);
      }
    } finally {
      globalThis.__auraAdminWarming = false;
    }
  })();
}

function normalizeUserRow(user: UserRow): UserRow {
  return {
    ...user,
    created_at: toIso(user.created_at),
    last_sign_in_at: toIso(user.last_sign_in_at),
    onboarding_completed_at: toIso(user.onboarding_completed_at),
    last_active_at: toIso(user.last_active_at),
    // Only the users list selects these; elsewhere they are absent, not unknown.
    install_channel: user.install_channel ?? null,
    install_detail: user.install_detail ?? null,
    install_app: user.install_app ?? null,
    install_timezone: user.install_timezone ?? null,
    user_source: user.user_source ?? null,
  };
}

function emptyTotals(): OverviewTotals {
  return {
    total_users: 0,
    new_24h: 0,
    new_7d: 0,
    active_1h: 0,
    active_24h: 0,
    active_7d: 0,
    active_30d: 0,
    onboarded: 0,
    anonymous: 0,
  };
}

// ---------------------------------------------------------------------------
// Activity feed
// ---------------------------------------------------------------------------

type QueryFn = Parameters<Parameters<typeof readOnly>[0]>[0];

async function feedRows(
  query: QueryFn,
  options: {
    since: string;
    includeSystem: boolean;
    action: string | null;
    limit: number;
    offset: number;
  },
): Promise<{ rows: FeedEvent[]; total: number; users: number }> {
  const union = activityUnionSql({ sinceParam: 1, includeSystem: options.includeSystem });
  const rows = await query<FeedEvent & { total: number; users: number }>(
    `with a as materialized (
       select * from (${union}) x where ($2::text is null or x.action = $2::text)
     )
     select a.user_id, a.at, a.action, a.detail,
            u.email::text as email, p.name, (u.id is null) as deleted,
            count(*) over ()::int as total,
            (select count(distinct user_id) from a)::int as users
     from a
     left join auth.users u on u.id = a.user_id
     left join public.profiles p on p.user_id = a.user_id
     order by a.at desc, a.action
     limit $3 offset $4`,
    [options.since, options.action, options.limit, options.offset],
  );

  // An offset past the end still needs the totals for the pager.
  if (rows.length === 0 && options.offset > 0) {
    const [counts] = await query<{ total: number; users: number }>(
      `select count(*)::int as total, count(distinct user_id)::int as users
       from (${union}) x where ($2::text is null or x.action = $2::text)`,
      [options.since, options.action],
    );
    return { rows: [], total: counts?.total ?? 0, users: counts?.users ?? 0 };
  }

  return {
    rows: rows.map(({ total: _total, users: _users, ...event }) => event),
    total: rows[0]?.total ?? 0,
    users: rows[0]?.users ?? 0,
  };
}

export interface Feed {
  timeZone: string;
  /** When the snapshot was read — the "now" for relative times on the page. */
  generatedAt: string;
  rows: FeedEvent[];
  total: number;
  users: number;
  pageSize: number;
}

export async function getFeed(params: FeedParams): Promise<Feed> {
  return cachedQuery(`feed:${JSON.stringify(params)}`, () =>
    readOnly(async (query, { timeZone }) => {
      const result = await feedRows(query, {
        since: hoursAgo(WINDOW_HOURS[params.window]),
        includeSystem: params.includeSystem,
        action: params.action === 'all' ? null : params.action,
        limit: PAGE_SIZE,
        offset: (params.page - 1) * PAGE_SIZE,
      });
      return { timeZone, generatedAt: new Date().toISOString(), pageSize: PAGE_SIZE, ...result };
    }),
  );
}

// ---------------------------------------------------------------------------
// Users list
// ---------------------------------------------------------------------------

export interface UserRow {
  id: string;
  email: string | null;
  name: string | null;
  created_at: string;
  last_sign_in_at: string | null;
  provider: string | null;
  is_anonymous: boolean;
  onboarding_completed_at: string | null;
  timezone: string | null;
  plan: PlanStatus;
  will_renew: boolean | null;
  product_id: string | null;
  last_active_at: string | null;
  last_action: string | null;
  last_action_detail: string | null;
  /** Her most recently seen install (#30); null before the app recorded one. */
  device_platform: string | null;
  device_model: string | null;
  app_version: string | null;
  app_build: string | null;
  /**
   * Where she installed from (`user_attribution`, #45): an `InstallChannel`,
   * or null when nothing was recorded (always on iOS).
   */
  install_channel: string | null;
  /** The campaign of a Meta install, or the utm source of a referral link; else null. */
  install_detail: string | null;
  /** The app or site she came from (`InstallApp`: facebook, instagram, tiktok, …); null when not recorded. */
  install_app: string | null;
  /**
   * The device timezone of her FIRST install (else her profile's), which
   * `location.ts` turns into the country she installed in. Null when unknown.
   */
  install_timezone: string | null;
  /** Where she came from (`UserSource`: facebook, instagram, tiktok, …); null = unknown (every iOS user). */
  user_source: string | null;
}

export interface UserList {
  timeZone: string;
  generatedAt: string;
  rows: UserRow[];
  total: number;
  pageSize: number;
}

/**
 * The newest user-initiated event per user — "last active" and "last action".
 * Scoped to one user (`$userParam`) on the detail page, so it reads only her rows.
 */
function lastEventCte(options?: { userParam?: number; sinceParam?: number }): string {
  const union = activityUnionSql({
    includeSystem: false,
    ...(options?.userParam !== undefined ? { userParam: options.userParam } : {}),
    ...(options?.sinceParam !== undefined ? { sinceParam: options.sinceParam } : {}),
  });
  return `last_event as (
  select distinct on (a.user_id) a.user_id, a.at, a.action, a.detail
  from (${union}) a
  order by a.user_id, a.at desc
)`;
}

/**
 * Her latest install's platform, model and app build (#30). Without the
 * `user_devices` table (a database the #29 migration has not reached) the same
 * columns are null, so filters simply match nobody instead of failing.
 */
function userRowsCte(withDevices: boolean, withAttribution: boolean): string {
  // Install source (#45). Without the table the columns are null and the
  // source filter matches only "not recorded".
  const attributionColumns = withAttribution
    ? `${installChannelSql('ua')} as install_channel,
         case ${installChannelSql('ua')}
              when 'meta' then coalesce(ua.campaign_name, ua.campaign_id)
              when 'referral' then ua.utm ->> 'utm_source'
         end as install_detail,
         ia.app as install_app`
    : 'null::text as install_channel, null::text as install_detail, null::text as install_app';
  const attributionJoin = withAttribution
    ? `left join public.user_attribution ua on ua.user_id = u.id
  left join lateral (select ${installAppSql('ua')} as app) ia on true`
    : '';
  const appExpr = withAttribution ? 'ia.app' : 'null::text';
  const deviceColumns = withDevices
    ? `dev.platform as device_platform, dev.device_model, dev.app_version, dev.app_build,
         coalesce(first_dev.timezone, p.timezone) as install_timezone`
    : `null::text as device_platform, null::text as device_model, null::text as app_version, null::text as app_build,
         p.timezone as install_timezone`;
  const deviceJoin = withDevices
    ? `left join lateral (
    select i.platform, i.device_model, i.app_version, i.app_build
    from public.user_devices ud
    join public.app_installs i on i.install_id = ud.install_id
    where ud.user_id = u.id
    order by ud.last_seen_at desc
    limit 1
  ) dev on true
  left join lateral (
    select i.timezone
    from public.user_devices ud
    join public.app_installs i on i.install_id = ud.install_id
    where ud.user_id = u.id and i.timezone is not null
    order by i.first_seen_at asc
    limit 1
  ) first_dev on true`
    : '';
  return `user_rows as (
  select u.id, u.email::text as email, p.name, u.created_at, u.last_sign_in_at,
         ${userSourceSql(appExpr)} as user_source,
         u.raw_app_meta_data ->> 'provider' as provider,
         coalesce(u.is_anonymous, false) as is_anonymous,
         p.onboarding_completed_at, p.timezone,
         ${PLAN_SQL} as plan, s.will_renew, s.product_id,
         le.at as last_active_at, le.action as last_action, le.detail as last_action_detail,
         ${deviceColumns},
         ${attributionColumns}
  from auth.users u
  left join public.profiles p on p.user_id = u.id
  left join public.subscription_state s on s.user_id = u.id
  left join last_event le on le.user_id = u.id
  ${attributionJoin}
  ${deviceJoin}
)`;
}

const SORT_SQL: Record<UserListParams['sort'], string> = {
  last_active: 'r.last_active_at desc nulls last, r.created_at desc',
  newest: 'r.created_at desc',
  oldest: 'r.created_at asc',
  name: `lower(coalesce(nullif(r.name, ''), r.email)) asc nulls last, r.created_at desc`,
  // Oldest builds first: who is still on a version we want to retire (#30).
  app_version: `(r.app_version is null), ${versionArraySql('r.app_version')} asc, r.last_active_at desc nulls last`,
};

const ACTIVE_SQL: Record<Exclude<UserListParams['active'], 'all'>, string> = {
  '24h': `r.last_active_at >= now() - interval '24 hours'`,
  '7d': `r.last_active_at >= now() - interval '7 days'`,
  '30d': `r.last_active_at >= now() - interval '30 days'`,
  dormant: `(r.last_active_at is null or r.last_active_at < now() - interval '30 days')`,
};

/** The Users filters as SQL: conditions over `user_rows r`, and their values. */
function userListFilter(params: UserListParams) {
  const values: unknown[] = [];
  const bind = (value: unknown) => {
    values.push(value);
    return `$${values.length}`;
  };

  // Push active-window lower bound down into every activity source when
  // filtering to a recent window (+1h buffer prevents boundary clock-skew misses).
  let sinceParam: number | undefined;
  if (params.active === '24h' || params.active === '7d' || params.active === '30d') {
    values.push(hoursAgo(WINDOW_HOURS[params.active] + 1));
    sinceParam = values.length;
  }

  const conditions: string[] = [];
  if (params.q) {
    const pattern = bind(likePattern(params.q));
    const idMatch = isUuid(params.q) ? ` or r.id = ${bind(params.q)}::uuid` : '';
    conditions.push(
      `(r.email ilike ${pattern} escape '\\' or r.name ilike ${pattern} escape '\\'${idMatch})`,
    );
  }
  if (params.active !== 'all') conditions.push(ACTIVE_SQL[params.active]);
  if (params.plan !== 'all') conditions.push(`r.plan = ${bind(params.plan)}`);
  if (params.onboarding === 'complete') conditions.push('r.onboarding_completed_at is not null');
  if (params.onboarding === 'incomplete') conditions.push('r.onboarding_completed_at is null');
  if (params.platform === 'none') conditions.push('r.device_platform is null');
  else if (params.platform !== 'all')
    conditions.push(`r.device_platform = ${bind(params.platform)}`);
  if (params.from === 'none') conditions.push('r.user_source is null');
  else if (params.from !== 'all') conditions.push(`r.user_source = ${bind(params.from)}`);
  if (params.country === 'none')
    conditions.push(
      `(r.install_timezone is null or not (r.install_timezone = any(${bind(Object.keys(TIMEZONE_COUNTRY))}::text[])))`,
    );
  else if (params.country !== 'all')
    conditions.push(
      `r.install_timezone = any(${bind(timezonesForCountry(params.country))}::text[])`,
    );
  if (params.appBelow) {
    const below = bind(params.appBelow);
    conditions.push(
      `(r.app_version is not null and ${versionArraySql('r.app_version')} < ${versionArraySql(`${below}::text`)})`,
    );
  }

  const cte = lastEventCte(sinceParam === undefined ? undefined : { sinceParam });
  const where = conditions.length ? `where ${conditions.join(' and ')}` : '';
  return { values, bind, cte, where };
}

export async function listUsers(params: UserListParams): Promise<UserList> {
  return cachedQuery(`users:${JSON.stringify(params)}`, () => {
    const { values, bind, cte, where } = userListFilter(params);
    const limit = bind(PAGE_SIZE);
    const offset = bind((params.page - 1) * PAGE_SIZE);

    return readOnly(async (query, { timeZone }) => {
      const [withDevices, withAttribution] = await Promise.all([
        tableExists(query, 'public.app_installs'),
        tableExists(query, 'public.user_attribution'),
      ]);
      const userRows = userRowsCte(withDevices, withAttribution);
      const rows = await query<UserRow & { total: number }>(
        `with ${cte}, ${userRows}
       select r.*, count(*) over ()::int as total
       from user_rows r
       ${where}
       order by ${SORT_SQL[params.sort]}
       limit ${limit} offset ${offset}`,
        values,
      );

      let total = rows[0]?.total ?? 0;
      if (rows.length === 0 && params.page > 1) {
        const [count] = await query<{ total: number }>(
          `with ${cte}, ${userRows}
         select count(*)::int as total from user_rows r
         ${where}`,
          values.slice(0, -2),
        );
        total = count?.total ?? 0;
      }

      return {
        timeZone,
        generatedAt: new Date().toISOString(),
        pageSize: PAGE_SIZE,
        total,
        rows: rows.map(({ total: _total, ...row }) => row),
      };
    });
  });
}

/** Everyone the filters match, up to `max` ids (the page number is ignored). */
export async function listUserIds(params: UserListParams, max: number): Promise<string[]> {
  const { values, bind, cte, where } = userListFilter(params);
  const limit = bind(max);
  return readOnly(async (query) => {
    const [withDevices, withAttribution] = await Promise.all([
      tableExists(query, 'public.app_installs'),
      tableExists(query, 'public.user_attribution'),
    ]);
    const rows = await query<{ id: string }>(
      `with ${cte}, ${userRowsCte(withDevices, withAttribution)}
       select r.id from user_rows r ${where} order by r.id limit ${limit}`,
      values,
    );
    return rows.map((row) => row.id);
  });
}

// ---------------------------------------------------------------------------
// One user
// ---------------------------------------------------------------------------

export interface UserProfile extends UserRow {
  pronoun: string | null;
  arrival_time: string | null;
  voice_id: string | null;
  profile_updated_at: string | null;
  email_confirmed_at: string | null;
  providers: string[] | null;
}

export interface SubscriptionDetail {
  entitlement: string;
  product_id: string | null;
  period_type: string | null;
  expires_at: string | null;
  will_renew: boolean;
  lapsed_at: string | null;
  last_event: string | null;
  last_event_at: string | null;
  rc_app_user_id: string | null;
  updated_at: string;
  /** A store sandbox / test purchase (#14). */
  is_sandbox: boolean;
  /** Why this account is in `internal_accounts`, if it is (#14). */
  internal_note: string | null;
  is_internal: boolean;
  /** `subscription_state.store`: 'razorpay' or null (the stores through RevenueCat). */
  store: 'razorpay' | null;
}

export interface RazorpaySubscriptionRow {
  id: string;
  plan: string;
  status: string;
  trial: boolean;
  trial_ends_at: string | null;
  current_end: string | null;
  will_renew: boolean;
  paid_count: number;
  amount_paise: number;
  is_test: boolean;
  created_at: string;
}

export interface ExternalTransactionRow {
  id: string;
  razorpay_subscription_id: string;
  kind: string;
  status: string;
  attempts: number;
  last_error: string | null;
  due_at: string;
  reported_at: string | null;
  created_at: string;
}

/** Her Razorpay subscriptions and what we owe (or told) Google; null before the migration. */
export interface RazorpayDetail {
  subscriptions: RazorpaySubscriptionRow[];
  transactions: ExternalTransactionRow[];
}

export interface UserCounts {
  moments_ready: number;
  letters: number;
  manifests: number;
  moments_kept: number;
  gratitude: number;
  affirmations_revealed: number;
  affirmations_saved: number;
  favorites: number;
  people: number;
  memories: number;
  notifications_sent: number;
  notifications_opened: number;
  push_tokens: number;
  manifest_used_latest_week: number | null;
  latest_week_start: string | null;
  active_days_30: number;
}

export interface SessionInfo {
  id: string;
  created_at: string | null;
  last_seen_at: string | null;
  user_agent: string | null;
  not_after: string | null;
}

export interface JobRow {
  id: string;
  artifact: string;
  status: string;
  attempt: number;
  error: string | null;
  latency_ms: number | null;
  created_at: string;
  finished_at: string | null;
}

export interface NotificationPrefs {
  arrival_enabled: boolean;
  affirmation_nudge: string;
  softened: boolean;
  ignored_arrival_count: number;
}

export interface TimelineEvent {
  at: string;
  action: string;
  detail: string | null;
}

/** One install of the app on one device (#29, #30). Device facts only. */
export interface DeviceRow {
  install_id: string;
  platform: string;
  device_model: string | null;
  device_type: string | null;
  manufacturer: string | null;
  os_name: string | null;
  os_version: string | null;
  app_version: string | null;
  app_build: string | null;
  locale: string | null;
  timezone: string | null;
  push_permission: string | null;
  usage_sharing: boolean;
  /** When the app was first opened on this install, possibly before she signed up. */
  install_first_seen_at: string;
  /** When she first / last used this install signed in. */
  first_seen_at: string;
  last_seen_at: string;
  signed_out_at: string | null;
  /** Other accounts that have signed in on this install (a shared or handed-down phone). */
  other_accounts: number;
  /** Place among ALL her installs by last seen, 1 = newest (#55; not just this page). */
  seen_rank: number;
  /**
   * She has a newer install on the same platform and model: probably a
   * reinstall (#55). Never true without a model ("Share usage data" off), so
   * two unnamed phones aren't mistaken for one.
   */
  replaced: boolean;
}

/** One page of a list, plus the full row count for the pager (#64). */
export interface Paged<T> {
  rows: T[];
  total: number;
}

/**
 * The support checks for one user (#28, item 4): did her first moment and
 * Letter arrive, are their audio files really in storage, when did we last
 * notify her, and what failed last. Facts only, no content.
 */
export interface SupportCheck {
  firstReadyAt: string | null;
  readyMoments: number;
  letterReadyAt: string | null;
  latest: {
    id: string;
    type: string;
    created_at: string;
    /** Null when storage can't be read by this role. */
    voice_file: boolean | null;
    music_file: boolean | null;
  } | null;
  /** Ready moments whose voice file is missing from storage. Null when storage can't be read. */
  missingVoiceFiles: number | null;
  lastNotification: { kind: string; sent_at: string; opened_at: string | null } | null;
  lastFailure: { artifact: string; error: string | null; created_at: string } | null;
}

/** Her `user_attribution` row (#45), with the channel the admin shows. */
export interface InstallAttribution {
  channel: string;
  /** An `InstallApp`: facebook, instagram, tiktok, play_store, … */
  app: string;
  source: string;
  platform: string;
  is_click_through: boolean | null;
  campaign_id: string | null;
  campaign_name: string | null;
  adgroup_id: string | null;
  adgroup_name: string | null;
  ad_id: string | null;
  account_id: string | null;
  objective: string | null;
  touch_at: string | null;
  utm: Record<string, string>;
  meta_source_app: string | null;
  created_at: string | null;
}

export interface UserDetail {
  timeZone: string;
  generatedAt: string;
  pageSize: number;
  profile: UserProfile;
  /** Installs, most recently seen first. Null when the table doesn't exist yet. */
  devices: Paged<DeviceRow> | null;
  /**
   * Her most recently seen installs (the first page), whatever page of
   * `devices` is shown: the jobs list looks up the device a job ran on here.
   */
  recentDevices: DeviceRow[] | null;
  /**
   * When the first install anywhere was recorded: the device-info release
   * (#29). Nothing before it is known, so an older account's earlier installs
   * are missing rather than absent (#60). Null with no installs or no table.
   */
  deviceInfoSince: string | null;
  support: SupportCheck;
  /**
   * Where she installed from (#45). `tracked` is false when the
   * `user_attribution` table has not reached this database; `row` is null
   * when nothing was recorded for her (always on iOS).
   */
  installSource: { tracked: boolean; row: InstallAttribution | null };
  subscription: SubscriptionDetail | null;
  /** Null while the Razorpay tables are not on this database. */
  razorpay: RazorpayDetail | null;
  counts: UserCounts;
  sessions: Paged<SessionInfo>;
  jobs: Paged<JobRow>;
  prefs: NotificationPrefs | null;
  /** What she did in the app. */
  timeline: Paged<TimelineEvent>;
  /** What happened to her account: pushes, subscription syncs, store billing. */
  systemTimeline: Paged<TimelineEvent>;
}

function emptyCounts(): UserCounts {
  return {
    moments_ready: 0,
    letters: 0,
    manifests: 0,
    moments_kept: 0,
    gratitude: 0,
    affirmations_revealed: 0,
    affirmations_saved: 0,
    favorites: 0,
    people: 0,
    memories: 0,
    notifications_sent: 0,
    notifications_opened: 0,
    push_tokens: 0,
    manifest_used_latest_week: null,
    latest_week_start: null,
    active_days_30: 0,
  };
}

/** jsonb renders `timestamp` (no zone) without an offset — it is UTC in GoTrue. */
function jsonTimestamp(value: unknown): string | null {
  if (typeof value !== 'string' || !value) return null;
  const hasZone = /([zZ]|[+-]\d{2}(:?\d{2})?)$/.test(value);
  const date = new Date(hasZone ? value : `${value}Z`);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/** One page of her installs, most recently seen first; the id breaks ties so pages don't overlap. */
async function deviceRows(query: QueryFn, id: string, page: number): Promise<Paged<DeviceRow>> {
  const offset = pageOffset(page);
  const rows = await query<DeviceRow & { total: number }>(
    `select i.install_id::text as install_id, i.platform, i.device_model, i.device_type,
            i.manufacturer, i.os_name, i.os_version, i.app_version, i.app_build,
            i.locale, i.timezone, i.push_permission, i.usage_sharing,
            i.first_seen_at as install_first_seen_at,
            ud.first_seen_at, ud.last_seen_at, ud.signed_out_at,
            (select count(*)::int from public.user_devices o
              where o.install_id = i.install_id and o.user_id <> ud.user_id) as other_accounts,
            (row_number() over (order by ud.last_seen_at desc, ud.install_id))::int as seen_rank,
            exists (
              select 1 from public.user_devices n
                join public.app_installs ni on ni.install_id = n.install_id
               where n.user_id = ud.user_id
                 and n.install_id <> ud.install_id
                 and ni.platform = i.platform
                 and ni.device_model = i.device_model
                 and ni.first_seen_at > i.first_seen_at
            ) as replaced,
            count(*) over ()::int as total
       from public.user_devices ud
       join public.app_installs i on i.install_id = ud.install_id
      where ud.user_id = $1::uuid
      order by ud.last_seen_at desc, ud.install_id
      limit $2 offset $3`,
    [id, PAGE_SIZE, offset],
  );

  let total = rows[0]?.total ?? 0;
  // An offset past the end still needs the total for the pager.
  if (rows.length === 0 && offset > 0) {
    const [count] = await query<{ total: number }>(
      `select count(*)::int as total
         from public.user_devices ud
         join public.app_installs i on i.install_id = ud.install_id
        where ud.user_id = $1::uuid`,
      [id],
    );
    total = count?.total ?? 0;
  }

  return {
    total,
    rows: rows.map(({ total: _total, ...device }) => ({
      ...device,
      install_first_seen_at: toIso(device.install_first_seen_at),
      first_seen_at: toIso(device.first_seen_at),
      last_seen_at: toIso(device.last_seen_at),
      signed_out_at: toIso(device.signed_out_at),
    })),
  };
}

/** Generated audio: `audio/{user_id}/{moment_id}.mp3`, the ambient mix beside it as `-music.mp3`. */
const AUDIO_BUCKET = 'audio';

async function supportCheck(query: QueryFn, id: string): Promise<SupportCheck> {
  // The dedicated read-only role may not be granted storage; then the file
  // checks show as unknown instead of failing the page.
  const [access] = await query<{ storage: boolean }>(
    `select coalesce(to_regclass('storage.objects') is not null
              and has_table_privilege('storage.objects', 'select'), false) as storage`,
  );
  const canReadStorage = access?.storage === true;
  const fileExists = (pathSql: string) =>
    canReadStorage
      ? `exists (select 1 from storage.objects o where o.bucket_id = '${AUDIO_BUCKET}' and o.name = ${pathSql})`
      : 'null::boolean';

  const [row] = await query<{
    first_ready_at: string | null;
    ready_moments: number;
    letter_ready_at: string | null;
    latest: SupportCheck['latest'];
    missing_voice: number | null;
    last_notification: SupportCheck['lastNotification'];
    last_failure: SupportCheck['lastFailure'];
  }>(
    `select
       (select min(m.created_at) from public.moments m
         where m.user_id = $1::uuid and m.status = 'ready') as first_ready_at,
       (select count(*)::int from public.moments m
         where m.user_id = $1::uuid and m.status = 'ready') as ready_moments,
       (select min(m.created_at) from public.moments m
         where m.user_id = $1::uuid and m.status = 'ready' and m.type = 'letter') as letter_ready_at,
       (select jsonb_build_object(
                 'id', m.id, 'type', m.type::text, 'created_at', m.created_at,
                 'voice_file', case when m.audio_path is null then false
                                    else ${fileExists('m.audio_path')} end,
                 'music_file', case when m.audio_path is null then false
                                    else ${fileExists(`regexp_replace(m.audio_path, '\\.mp3$', '-music.mp3')`)} end)
          from public.moments m
         where m.user_id = $1::uuid and m.status = 'ready'
         order by m.created_at desc, m.id desc limit 1) as latest,
       ${
         canReadStorage
           ? `(select count(*)::int from public.moments m
                where m.user_id = $1::uuid and m.status = 'ready'
                  and (m.audio_path is null or not ${fileExists('m.audio_path')}))`
           : 'null::int'
       } as missing_voice,
       (select jsonb_build_object('kind', n.kind, 'sent_at', n.sent_at, 'opened_at', n.opened_at)
          from public.notification_sends n
         where n.user_id = $1::uuid
         order by n.sent_at desc, n.id desc limit 1) as last_notification,
       (select jsonb_build_object('artifact', j.artifact::text, 'error', j.error, 'created_at', j.created_at)
          from public.generation_jobs j
         where j.user_id = $1::uuid and j.status in ('failed', 'qa_failed')
         order by j.created_at desc, j.id desc limit 1) as last_failure`,
    [id],
  );

  return {
    firstReadyAt: toIso(row?.first_ready_at),
    readyMoments: row?.ready_moments ?? 0,
    letterReadyAt: toIso(row?.letter_ready_at),
    latest: row?.latest ? { ...row.latest, created_at: toIso(row.latest.created_at) } : null,
    missingVoiceFiles: row?.missing_voice ?? null,
    lastNotification: row?.last_notification
      ? {
          ...row.last_notification,
          sent_at: toIso(row.last_notification.sent_at),
          opened_at: toIso(row.last_notification.opened_at),
        }
      : null,
    lastFailure: row?.last_failure
      ? { ...row.last_failure, created_at: toIso(row.last_failure.created_at) }
      : null,
  };
}

export async function getUser(
  id: string,
  pages: UserDetailPages = { timeline: 1, system: 1, jobs: 1, sessions: 1, devices: 1 },
): Promise<UserDetail | null> {
  if (!isUuid(id)) return null;

  return cachedQuery(`user:${id}:${JSON.stringify(pages)}`, () =>
    readOnly(async (query, { timeZone }) => {
      const userActivityAll = activityUnionSql({ includeSystem: true, userParam: 1 });
      const [row] = await query<{
        profile: UserProfile | null;
        subscription: SubscriptionDetail | null;
        counts: UserCounts | null;
        sessions: { s: Record<string, unknown>; last_refresh: unknown }[];
        sessions_total: number;
        jobs: JobRow[];
        jobs_total: number;
        prefs: NotificationPrefs | null;
        timeline: TimelineEvent[];
        timeline_total: number;
        system_timeline: TimelineEvent[];
        system_timeline_total: number;
      }>(
        `with user_act as materialized (
         select a.at, a.action, a.detail
         from (${userActivityAll}) a
       ),
       last_event as (
         select a.at, a.action, a.detail
         from user_act a
         where a.action not in (${SYSTEM_ACTIONS_SQL})
         order by a.at desc
         limit 1
       ),
       profile_row as (
         select u.id, u.email::text as email, p.name, u.created_at, u.last_sign_in_at,
                u.raw_app_meta_data ->> 'provider' as provider,
                coalesce(u.is_anonymous, false) as is_anonymous,
                p.onboarding_completed_at, p.timezone,
                ${PLAN_SQL} as plan, s.will_renew, s.product_id,
                le.at as last_active_at, le.action as last_action, le.detail as last_action_detail,
                p.pronoun, p.arrival_time::text as arrival_time, p.voice_id,
                p.updated_at as profile_updated_at, u.email_confirmed_at,
                array(select jsonb_array_elements_text(coalesce(u.raw_app_meta_data -> 'providers', '[]'::jsonb))) as providers
         from auth.users u
         left join public.profiles p on p.user_id = u.id
         left join public.subscription_state s on s.user_id = u.id
         left join last_event le on true
         where u.id = $1::uuid
       ),
       sub_row as (
         select entitlement::text as entitlement, product_id, period_type::text as period_type,
                expires_at, will_renew, lapsed_at, last_event, last_event_at, rc_app_user_id, updated_at,
                is_sandbox, to_jsonb(subscription_state) ->> 'store' as store,
                exists (select 1 from public.internal_accounts ia where ia.user_id = $1::uuid) as is_internal,
                (select ia.note from public.internal_accounts ia where ia.user_id = $1::uuid) as internal_note
         from public.subscription_state where user_id = $1::uuid
       ),
       counts_row as (
         select
           (select count(*) from public.moments where user_id = $1::uuid and status = 'ready')::int as moments_ready,
           (select count(*) from public.moments where user_id = $1::uuid and status = 'ready' and type = 'letter')::int as letters,
           (select count(*) from public.moments where user_id = $1::uuid and status = 'ready' and type = 'ondemand')::int as manifests,
           (select count(*) from public.moments where user_id = $1::uuid and favorited_at is not null)::int as moments_kept,
           (select count(*) from public.gratitude_entries where user_id = $1::uuid)::int as gratitude,
           (select count(*) from public.affirmations where user_id = $1::uuid and revealed_at is not null)::int as affirmations_revealed,
           (select count(*) from public.affirmations where user_id = $1::uuid and saved_at is not null)::int as affirmations_saved,
           (select count(*) from public.favorites where user_id = $1::uuid)::int as favorites,
           (select count(*) from public.people where user_id = $1::uuid and active)::int as people,
           (select count(*) from public.memory_items where user_id = $1::uuid and deleted_at is null)::int as memories,
           (select count(*) from public.notification_sends where user_id = $1::uuid)::int as notifications_sent,
           (select count(*) from public.notification_sends where user_id = $1::uuid and opened_at is not null)::int as notifications_opened,
           (select count(*) from public.notification_tokens where user_id = $1::uuid and active)::int as push_tokens,
           (select manifest_used from public.usage_credits where user_id = $1::uuid order by week_start desc limit 1) as manifest_used_latest_week,
           (select to_char(week_start, 'YYYY-MM-DD') from public.usage_credits where user_id = $1::uuid order by week_start desc limit 1) as latest_week_start,
           (select count(distinct (a.at at time zone $3::text)::date) from user_act a
              where a.action not in (${SYSTEM_ACTIONS_SQL}) and a.at >= $2::timestamptz)::int as active_days_30
       ),
       session_rows as (
         select to_jsonb(s) as s,
                (select max(rt.created_at) from auth.refresh_tokens rt where rt.session_id = s.id) as last_refresh,
                s.created_at as sort_at, s.id as sort_id
         from auth.sessions s
         where s.user_id = $1::uuid
         order by s.created_at desc, s.id desc
         limit $4 offset $7
       ),
       job_rows as (
         select id, artifact::text as artifact, status::text as status, attempt,
                left(error, 240) as error, latency_ms, created_at, finished_at
         from public.generation_jobs
         where user_id = $1::uuid
         order by created_at desc, id desc
         limit $4 offset $6
       ),
       prefs_row as (
         select arrival_enabled, affirmation_nudge::text as affirmation_nudge, softened, ignored_arrival_count
         from public.notification_prefs where user_id = $1::uuid
       ),
       timeline_rows as (
         select a.at, a.action, a.detail
         from user_act a
         where a.action not in (${SYSTEM_ACTIONS_SQL})
         order by a.at desc, a.action, a.detail
         limit $4 offset $5
       ),
       system_rows as (
         select a.at, a.action, a.detail
         from user_act a
         where a.action in (${SYSTEM_ACTIONS_SQL})
         order by a.at desc, a.action, a.detail
         limit $4 offset $8
       )
       select
         (select row_to_json(profile_row) from profile_row) as profile,
         (select row_to_json(sub_row) from sub_row) as subscription,
         (select row_to_json(counts_row) from counts_row) as counts,
         (select coalesce(jsonb_agg(jsonb_build_object('s', r.s, 'last_refresh', r.last_refresh)
                                    order by r.sort_at desc, r.sort_id desc), '[]'::jsonb)
            from session_rows r) as sessions,
         (select count(*)::int from auth.sessions where user_id = $1::uuid) as sessions_total,
         (select coalesce(jsonb_agg(job_rows order by job_rows.created_at desc, job_rows.id desc), '[]'::jsonb) from job_rows) as jobs,
         (select count(*)::int from public.generation_jobs where user_id = $1::uuid) as jobs_total,
         (select row_to_json(prefs_row) from prefs_row) as prefs,
         (select coalesce(jsonb_agg(timeline_rows order by timeline_rows.at desc, timeline_rows.action, timeline_rows.detail), '[]'::jsonb) from timeline_rows) as timeline,
         (select count(*)::int from user_act a where a.action not in (${SYSTEM_ACTIONS_SQL})) as timeline_total,
         (select coalesce(jsonb_agg(system_rows order by system_rows.at desc, system_rows.action, system_rows.detail), '[]'::jsonb) from system_rows) as system_timeline,
         (select count(*)::int from user_act a where a.action in (${SYSTEM_ACTIONS_SQL})) as system_timeline_total`,
        [
          id,
          hoursAgo(WINDOW_HOURS['30d']),
          timeZone,
          PAGE_SIZE,
          pageOffset(pages.timeline),
          pageOffset(pages.jobs),
          pageOffset(pages.sessions),
          pageOffset(pages.system),
        ],
      );

      if (!row?.profile) return null;

      const profile: UserProfile = {
        ...row.profile,
        ...normalizeUserRow(row.profile),
        profile_updated_at: toIso(row.profile.profile_updated_at),
        email_confirmed_at: toIso(row.profile.email_confirmed_at),
      };

      const subscription: SubscriptionDetail | null = row.subscription
        ? {
            ...row.subscription,
            expires_at: toIso(row.subscription.expires_at),
            lapsed_at: toIso(row.subscription.lapsed_at),
            last_event_at: toIso(row.subscription.last_event_at),
            updated_at: toIso(row.subscription.updated_at),
          }
        : null;

      const sessions: SessionInfo[] = (row.sessions ?? []).map(({ s, last_refresh }) => {
        const seen = [
          jsonTimestamp(last_refresh),
          jsonTimestamp(s.refreshed_at),
          jsonTimestamp(s.updated_at),
        ]
          .filter((v): v is string => typeof v === 'string')
          .sort()
          .at(-1);
        return {
          id: String(s.id ?? ''),
          created_at: jsonTimestamp(s.created_at),
          last_seen_at: seen ?? jsonTimestamp(s.created_at),
          user_agent: typeof s.user_agent === 'string' ? s.user_agent : null,
          not_after: jsonTimestamp(s.not_after),
        };
      });

      const jobs: JobRow[] = (row.jobs ?? []).map((job) => ({
        ...job,
        created_at: toIso(job.created_at),
        finished_at: toIso(job.finished_at),
      }));

      const toEvents = (events: TimelineEvent[] | null): TimelineEvent[] =>
        (events ?? []).map((event) => ({ ...event, at: toIso(event.at) }));

      let devices: Paged<DeviceRow> | null = null;
      let recentDevices: DeviceRow[] | null = null;
      let deviceInfoSince: string | null = null;
      if (await tableExists(query, 'public.app_installs')) {
        devices = await deviceRows(query, id, pages.devices);
        recentDevices = pages.devices === 1 ? devices.rows : (await deviceRows(query, id, 1)).rows;
        const [since] = await query<{ since: string | null }>(
          `select min(first_seen_at) as since from public.app_installs`,
        );
        deviceInfoSince = toIso(since?.since);
        // Where she installed: her first install's device timezone (location.ts).
        const [first] = await query<{ timezone: string | null }>(
          `select i.timezone
             from public.user_devices ud
             join public.app_installs i on i.install_id = ud.install_id
            where ud.user_id = $1::uuid and i.timezone is not null
            order by i.first_seen_at asc
            limit 1`,
          [id],
        );
        profile.install_timezone = first?.timezone ?? null;
      }
      profile.install_timezone ??= profile.timezone;

      const support = await supportCheck(query, id);

      let razorpay: RazorpayDetail | null = null;
      if (
        (await tableExists(query, 'public.razorpay_subscriptions')) &&
        (await tableExists(query, 'public.google_external_transactions'))
      ) {
        const subscriptions = await query<RazorpaySubscriptionRow>(
          `select id, plan, status, trial, trial_ends_at, current_end, will_renew, paid_count,
                  amount_paise, is_test, created_at
             from public.razorpay_subscriptions
            where user_id = $1::uuid
            order by created_at desc
            limit 10`,
          [id],
        );
        const transactions = await query<ExternalTransactionRow>(
          `select id, razorpay_subscription_id, kind, status, attempts, last_error, due_at,
                  reported_at, created_at
             from public.google_external_transactions
            where user_id = $1::uuid
            order by created_at desc
            limit 20`,
          [id],
        );
        razorpay = {
          subscriptions: subscriptions.map((s) => ({
            ...s,
            trial_ends_at: toIso(s.trial_ends_at),
            current_end: toIso(s.current_end),
            created_at: toIso(s.created_at),
          })),
          transactions: transactions.map((t) => ({
            ...t,
            due_at: toIso(t.due_at),
            reported_at: toIso(t.reported_at),
            created_at: toIso(t.created_at),
          })),
        };
      }

      const installSource: UserDetail['installSource'] = { tracked: false, row: null };
      if (await tableExists(query, 'public.user_attribution')) {
        installSource.tracked = true;
        const [attribution] = await query<InstallAttribution>(
          `select ${installChannelSql('ua')} as channel, ${installAppSql('ua')} as app,
                  ua.source, ua.platform,
                  ua.is_click_through, ua.campaign_id, ua.campaign_name, ua.adgroup_id,
                  ua.adgroup_name, ua.ad_id, ua.account_id, ua.objective, ua.touch_at,
                  ua.utm, ua.meta_source_app, ua.created_at
             from public.user_attribution ua
            where ua.user_id = $1::uuid`,
          [id],
        );
        if (attribution) {
          installSource.row = attribution;
          profile.install_channel = attribution.channel;
          profile.install_app = attribution.app;
          if (attribution.channel === 'meta') {
            profile.install_detail = attribution.campaign_name ?? attribution.campaign_id;
          } else if (attribution.channel === 'referral') {
            profile.install_detail = attribution.utm?.utm_source ?? null;
          }
        }
      }

      return {
        timeZone,
        generatedAt: new Date().toISOString(),
        pageSize: PAGE_SIZE,
        profile,
        devices,
        recentDevices,
        deviceInfoSince,
        support,
        installSource,
        subscription,
        razorpay,
        counts: row.counts ?? emptyCounts(),
        sessions: { rows: sessions, total: row.sessions_total ?? 0 },
        jobs: { rows: jobs, total: row.jobs_total ?? 0 },
        prefs: row.prefs ?? null,
        timeline: { rows: toEvents(row.timeline), total: row.timeline_total ?? 0 },
        systemTimeline: {
          rows: toEvents(row.system_timeline),
          total: row.system_timeline_total ?? 0,
        },
      };
    }),
  );
}

// ---------------------------------------------------------------------------
// Device breakdown (#30)
// ---------------------------------------------------------------------------

export interface BreakdownRow {
  value: string | null;
  users: number;
}

export interface DeviceBreakdown {
  /** Users whose latest install was seen in the window. */
  users: number;
  /** Installs opened in the window, signed in or not. */
  installs: number;
  /** Of those, installs no account has ever signed in on (opened, never signed up). */
  installsNeverSignedIn: number;
  windowDays: number;
  platforms: BreakdownRow[];
  osVersions: BreakdownRow[];
  appVersions: BreakdownRow[];
}

const BREAKDOWN_WINDOW_DAYS = 30;

/**
 * Active users by platform, OS version and app build, from each user's most
 * recently seen install in the last 30 days. Answers "how many are still on an
 * old build?" before the minimum version is raised on the App versions page.
 * Null when the `user_devices` table doesn't exist yet.
 */
export async function getDeviceBreakdown(): Promise<DeviceBreakdown | null> {
  return cachedQuery('device-breakdown', () =>
    readOnly(async (query) => {
      if (!(await tableExists(query, 'public.app_installs'))) return null;

      const [row] = await query<{
        users: number;
        installs: number;
        installs_never_signed_in: number;
        platforms: BreakdownRow[];
        os_versions: BreakdownRow[];
        app_versions: BreakdownRow[];
      }>(
        `with latest as (
           select distinct on (ud.user_id) ud.user_id, i.platform, i.os_name, i.os_version,
                  i.app_version, i.app_build
             from public.user_devices ud
             join public.app_installs i on i.install_id = ud.install_id
             join auth.users u on u.id = ud.user_id
            where ud.last_seen_at >= now() - make_interval(days => $1::int)
            order by ud.user_id, ud.last_seen_at desc
         ),
         recent_installs as (
           select i.install_id,
                  not exists (select 1 from public.user_devices ud where ud.install_id = i.install_id) as never_signed_in
             from public.app_installs i
            where i.last_seen_at >= now() - make_interval(days => $1::int)
         ),
         platforms as (
           select platform as value, count(*)::int as users from latest group by 1
         ),
         os_versions as (
           select concat_ws(' ', coalesce(os_name, case platform when 'ios' then 'iOS' else 'Android' end), os_version) as value,
                  count(*)::int as users
             from latest where os_version is not null group by 1
         ),
         app_versions as (
           select case when app_build is null then app_version else app_version || ' (' || app_build || ')' end as value,
                  min(${versionArraySql('app_version')}) as sort_key,
                  count(*)::int as users
             from latest group by 1
         )
         select (select count(*)::int from latest) as users,
                (select count(*)::int from recent_installs) as installs,
                (select count(*)::int from recent_installs where never_signed_in) as installs_never_signed_in,
                (select coalesce(jsonb_agg(jsonb_build_object('value', value, 'users', users) order by users desc), '[]'::jsonb) from platforms) as platforms,
                (select coalesce(jsonb_agg(jsonb_build_object('value', value, 'users', users) order by users desc, value), '[]'::jsonb)
                   from os_versions) as os_versions,
                (select coalesce(jsonb_agg(jsonb_build_object('value', value, 'users', users) order by sort_key desc, value desc), '[]'::jsonb) from app_versions) as app_versions`,
        [BREAKDOWN_WINDOW_DAYS],
      );

      return {
        users: row?.users ?? 0,
        installs: row?.installs ?? 0,
        installsNeverSignedIn: row?.installs_never_signed_in ?? 0,
        windowDays: BREAKDOWN_WINDOW_DAYS,
        platforms: row?.platforms ?? [],
        // The long tail of OS builds is folded into "Other".
        osVersions: topWithOther(row?.os_versions ?? [], 8),
        appVersions: row?.app_versions ?? [],
      };
    }),
  );
}

// ---------------------------------------------------------------------------
// Where users came from (#45, /go/ links)
// ---------------------------------------------------------------------------

const INSTALL_SOURCE_RECENT_DAYS = 30;

export interface UserSourceRow {
  /** A `UserSource`; null = unknown. */
  source: string | null;
  users: number;
  recent: number;
}

/** Accounts by where they came from: Facebook, Instagram, TikTok, … (user-source.ts). */
export async function getUserSources(): Promise<UserSourceRow[]> {
  return cachedQuery('user-sources', () =>
    readOnly(async (query) => {
      const withAttribution = await tableExists(query, 'public.user_attribution');
      const appJoin = withAttribution
        ? `left join public.user_attribution ua on ua.user_id = u.id
               left join lateral (select ${installAppSql('ua')} as app) ia on true`
        : '';
      return query<UserSourceRow>(
        `select c.source, count(*)::int as users,
                count(*) filter (where c.created_at >= now() - make_interval(days => $1::int))::int as recent
           from (
             select ${userSourceSql(withAttribution ? 'ia.app' : 'null::text')} as source,
                    u.created_at
               from auth.users u
               ${appJoin}
           ) c
          group by c.source
          order by (c.source is null), users desc`,
        [INSTALL_SOURCE_RECENT_DAYS],
      );
    }),
  );
}

export interface LinkClickRow {
  /** The `<source>` of a `/go/<source>` link, e.g. "instagram". */
  source: string;
  ios: number;
  android: number;
  other: number;
  /** All platforms, in the last `recentDays`. */
  recent: number;
  total: number;
}

export interface LinkClicks {
  recentDays: number;
  rows: LinkClickRow[];
}

/**
 * Taps on the `/go/<source>` download links, per source and platform. The only
 * per-source number for iOS, where the store passes nothing on to the app.
 * Null when the link_clicks migration hasn't reached this database.
 */
export async function getLinkClicks(): Promise<LinkClicks | null> {
  return cachedQuery('link-clicks', () =>
    readOnly(async (query) => {
      if (!(await tableExists(query, 'public.link_clicks'))) return null;
      const rows = await query<LinkClickRow>(
        `select source,
                count(*) filter (where platform = 'ios')::int as ios,
                count(*) filter (where platform = 'android')::int as android,
                count(*) filter (where platform = 'other')::int as other,
                count(*) filter (where clicked_at >= now() - make_interval(days => $1::int))::int as recent,
                count(*)::int as total
           from public.link_clicks
          group by source
          order by total desc`,
        [INSTALL_SOURCE_RECENT_DAYS],
      );
      return { recentDays: INSTALL_SOURCE_RECENT_DAYS, rows };
    }),
  );
}

export interface InstallCountryRow {
  /** ISO 3166 code; null = no timezone, or one that names no country ("UTC"). */
  country: string | null;
  users: number;
  /** Of those, signed up in the last `recentDays`. */
  recent: number;
}

export interface InstallCountries {
  total: number;
  recentDays: number;
  rows: InstallCountryRow[];
}

/**
 * Accounts by the country they installed in: the first install's device
 * timezone, else the profile's (same as the users list). Grouped by timezone in
 * SQL, then by country here, since the timezone → country map is in location.ts.
 */
export async function getInstallCountries(): Promise<InstallCountries> {
  return cachedQuery('install-countries', () =>
    readOnly(async (query) => {
      const withDevices = await tableExists(query, 'public.app_installs');
      const firstDevice = withDevices
        ? `(select i.timezone
              from public.user_devices ud
              join public.app_installs i on i.install_id = ud.install_id
             where ud.user_id = u.id and i.timezone is not null
             order by i.first_seen_at asc
             limit 1)`
        : 'null::text';
      const rows = await query<{ timezone: string | null; users: number; recent: number }>(
        `select c.timezone, count(*)::int as users,
                count(*) filter (where c.created_at >= now() - make_interval(days => $1::int))::int as recent
           from (
             select coalesce(${firstDevice}, p.timezone) as timezone, u.created_at
               from auth.users u
               left join public.profiles p on p.user_id = u.id
           ) c
          group by c.timezone`,
        [INSTALL_SOURCE_RECENT_DAYS],
      );
      const byCountry = new Map<string | null, InstallCountryRow>();
      for (const row of rows) {
        const country = countryFromTimezone(row.timezone);
        const entry = byCountry.get(country) ?? { country, users: 0, recent: 0 };
        entry.users += row.users;
        entry.recent += row.recent;
        byCountry.set(country, entry);
      }
      const sorted = [...byCountry.values()].sort(
        (a, b) => Number(a.country === null) - Number(b.country === null) || b.users - a.users,
      );
      return {
        total: sorted.reduce((sum, row) => sum + row.users, 0),
        recentDays: INSTALL_SOURCE_RECENT_DAYS,
        rows: sorted,
      };
    }),
  );
}

// ---------------------------------------------------------------------------
// App versions (force update)
// ---------------------------------------------------------------------------

/**
 * Both `app_config` rows, iOS first. Null when the table does not exist yet
 * (the migration has not reached this database), so the page can say so
 * instead of failing.
 */
export interface AppConfigs {
  rows: AppConfigRow[];
  timeZone: string;
  generatedAt: string;
}

export async function getAppConfigs(options?: { fresh?: boolean }): Promise<AppConfigs | null> {
  return cachedQuery(
    'app-config',
    () =>
      readOnly(async (query, { timeZone }) => {
        if (!(await tableExists(query, 'public.app_config'))) return null;

        const rows = await query<{
          platform: Platform;
          min_version: string;
          latest_version: string;
          store_url: string;
          message: string | null;
          updated_at: string;
          revision: string;
        }>(
          `select platform, min_version, latest_version, store_url, message, updated_at,
              updated_at::text as revision
         from public.app_config
        order by case platform when 'ios' then 0 else 1 end`,
        );
        return {
          rows: rows.map((row) => ({
            platform: row.platform,
            minVersion: row.min_version,
            latestVersion: row.latest_version,
            storeUrl: row.store_url,
            message: row.message,
            updatedAt: row.updated_at,
            revision: row.revision,
          })),
          timeZone,
          generatedAt: new Date().toISOString(),
        };
      }),
    options?.fresh ? { fresh: true } : undefined,
  );
}

// ---------------------------------------------------------------------------
// Admin actions (audit log of test-user deletion, #62)
// ---------------------------------------------------------------------------

export interface AdminActionRow {
  id: string;
  action: 'sandbox_delete' | 'sandbox_reset' | 'mark_internal';
  actor: string;
  userCount: number;
  succeeded: number;
  failed: number;
  status: 'running' | 'completed' | 'partial' | 'failed';
  startedAt: string;
  finishedAt: string | null;
}

export interface AdminActions {
  rows: AdminActionRow[];
  timeZone: string;
  generatedAt: string;
}

/**
 * The most recent runs, newest first. Read-only like every other page query;
 * the backend writes the rows. Null when the table isn't on this database yet.
 */
export async function getAdminActions(limit = 20): Promise<AdminActions | null> {
  return cachedQuery(`admin-actions:${limit}`, () =>
    readOnly(async (query, { timeZone }) => {
      if (!(await tableExists(query, 'public.admin_actions'))) return null;
      const rows = await query<{
        id: string;
        action: AdminActionRow['action'];
        actor: string;
        user_count: number;
        succeeded: number;
        failed: number;
        status: AdminActionRow['status'];
        started_at: string;
        finished_at: string | null;
      }>(
        `select a.id, a.action, a.actor, cardinality(a.user_ids) as user_count,
              (select count(*) from jsonb_each(a.results) r where (r.value ->> 'ok')::boolean) as succeeded,
              (select count(*) from jsonb_each(a.results) r where (r.value ->> 'ok')::boolean is not true) as failed,
              a.status, a.started_at, a.finished_at
         from public.admin_actions a
        order by a.started_at desc, a.id
        limit $1`,
        [limit],
      );
      return {
        rows: rows.map((row) => ({
          id: row.id,
          action: row.action,
          actor: row.actor,
          userCount: row.user_count,
          succeeded: Number(row.succeeded),
          failed: Number(row.failed),
          status: row.status,
          startedAt: row.started_at,
          finishedAt: row.finished_at,
        })),
        timeZone,
        generatedAt: new Date().toISOString(),
      };
    }),
  );
}

// ---------------------------------------------------------------------------
// Support tickets (app) and messages (website)
// ---------------------------------------------------------------------------

interface TicketPerson {
  user_id: string;
  /** The account behind the ticket; null when it is anonymous. */
  account_email: string | null;
  name: string | null;
  is_anonymous: boolean;
}

export interface SupportTicketRow extends TicketPerson {
  id: string;
  topic: string | null;
  status: TicketStatus;
  urgent: boolean;
  platform: string | null;
  app_version: string | null;
  last_message_at: string;
  /** The newest message and who wrote it. */
  preview: string;
  preview_author: 'user' | 'team';
  messages: number;
}

export interface SupportTickets {
  timeZone: string;
  generatedAt: string;
  rows: SupportTicketRow[];
  total: number;
  /** Tickets per status, regardless of the search. */
  counts: Record<TicketStatus, number>;
  pageSize: number;
}

/** Joins that turn a ticket (`t`) into a person. */
const TICKET_PERSON = `
  left join auth.users u on u.id = t.user_id
  left join public.profiles p on p.user_id = t.user_id`;
const TICKET_PERSON_COLUMNS = `
  t.user_id, u.email::text as account_email, p.name,
  coalesce(u.is_anonymous, false) as is_anonymous`;

/**
 * Support tickets from the app, urgent and then newest first. Null when the
 * table does not exist yet (the migration has not reached this database), so
 * the page can say so. Never cached: a new ticket has to show.
 */
export async function getSupportTickets(params: SupportParams): Promise<SupportTickets | null> {
  const values: unknown[] = [];
  const bind = (value: unknown) => {
    values.push(value);
    return `$${values.length}`;
  };

  const where: string[] = [];
  if (params.status !== 'all') where.push(`t.status = ${bind(params.status)}`);
  if (params.q) {
    const pattern = bind(likePattern(params.q));
    where.push(`(t.reply_email ilike ${pattern} escape '\\'
               or u.email ilike ${pattern} escape '\\'
               or p.name ilike ${pattern} escape '\\'
               or t.id::text ilike ${pattern} escape '\\'
               or exists (select 1 from public.support_ticket_messages s
                           where s.ticket_id = t.id and s.body ilike ${pattern} escape '\\'))`);
  }
  const limit = bind(PAGE_SIZE);
  const offset = bind((params.page - 1) * PAGE_SIZE);

  return readOnly(async (query, { timeZone }) => {
    if (!(await tableExists(query, 'public.support_tickets'))) return null;

    const [row] = await query<{
      rows: SupportTicketRow[];
      total: number;
      counts: Partial<Record<TicketStatus, number>>;
    }>(
      `with filtered as (
         select t.id, t.topic, t.status, t.urgent, t.platform, t.app_version, t.last_message_at,
                -- A closed or answered one is no longer waiting for us.
                (t.urgent and t.status in ('open', 'in_progress')) as first,
                ${TICKET_PERSON_COLUMNS}
           from public.support_tickets t ${TICKET_PERSON}
           ${where.length ? `where ${where.join(' and ')}` : ''}
       ),
       paged as (
         select f.*, m.body as preview, m.author as preview_author,
                (select count(*)::int from public.support_ticket_messages c
                  where c.ticket_id = f.id) as messages
           from (select * from filtered
                  order by first desc, last_message_at desc
                  limit ${limit} offset ${offset}) f
           left join lateral (
             select left(s.body, 300) as body, s.author
               from public.support_ticket_messages s
              where s.ticket_id = f.id
              order by s.created_at desc limit 1
           ) m on true
       )
       select
         (select coalesce(jsonb_agg(paged order by paged.first desc, paged.last_message_at desc), '[]'::jsonb)
            from paged) as rows,
         (select count(*)::int from filtered) as total,
         (select coalesce(jsonb_object_agg(s.status, s.n), '{}'::jsonb)
            from (select status, count(*)::int as n from public.support_tickets group by status) s
         ) as counts`,
      values,
    );

    return {
      timeZone,
      generatedAt: new Date().toISOString(),
      rows: (row?.rows ?? []).map((r) => ({ ...r, last_message_at: toIso(r.last_message_at) })),
      total: row?.total ?? 0,
      counts: { open: 0, in_progress: 0, answered: 0, closed: 0, ...row?.counts },
      pageSize: PAGE_SIZE,
    };
  });
}

export interface SupportTicketDetail {
  timeZone: string;
  generatedAt: string;
  ticket: TicketPerson & {
    id: string;
    topic: string | null;
    status: TicketStatus;
    urgent: boolean;
    from_old_form: boolean;
    reply_email: string | null;
    platform: string | null;
    app_version: string | null;
  };
  /** Oldest first. */
  messages: {
    id: string;
    author: 'user' | 'team';
    actor: string | null;
    body: string;
    created_at: string;
  }[];
  lastTeamMessageId: string | null;
  /** They opened the conversation after the team's last message. */
  seen: boolean;
}

/** One ticket with its conversation. Never cached: someone is answering it. */
export async function getSupportTicket(id: string): Promise<SupportTicketDetail | null> {
  return readOnly(async (query, { timeZone }) => {
    if (!(await tableExists(query, 'public.support_tickets'))) return null;
    const [row] = await query<SupportTicketDetail['ticket'] & { seen: boolean }>(
      `select t.id, t.topic, t.status, t.urgent, t.from_old_form, t.reply_email, t.platform,
              t.app_version, coalesce(t.user_read_at >= t.last_team_message_at, false) as seen,
              ${TICKET_PERSON_COLUMNS}
         from public.support_tickets t ${TICKET_PERSON}
        where t.id = $1`,
      [id],
    );
    if (!row) return null;
    const messages = await query<SupportTicketDetail['messages'][number]>(
      `select id, author, actor, body, created_at
         from public.support_ticket_messages
        where ticket_id = $1
        order by created_at`,
      [id],
    );
    const { seen, ...ticket } = row;
    return {
      timeZone,
      generatedAt: new Date().toISOString(),
      ticket,
      messages: messages.map((m) => ({ ...m, created_at: toIso(m.created_at) })),
      lastTeamMessageId: messages.findLast((m) => m.author === 'team')?.id ?? null,
      seen,
    };
  });
}

/** A message from the website's /support form (its own Supabase project). */
export interface WebSupportMessageRow {
  id: string;
  name: string | null;
  email: string;
  category: string;
  message: string;
  source: string | null;
  country: string | null;
  created_at: string;
}

export type WebSupportMessages =
  | { status: 'unconfigured' }
  | { status: 'missing-table' }
  | {
      status: 'ok';
      timeZone: string;
      generatedAt: string;
      rows: WebSupportMessageRow[];
      total: number;
      lastWeek: number;
      pageSize: number;
    };

/**
 * The website support inbox, newest first, read over WEB_DATABASE_URL.
 * `unconfigured` when that variable is unset; `missing-table` until the
 * website's migration (create_support_messages) has been run there.
 */
export async function getWebSupportMessages(params: SupportParams): Promise<WebSupportMessages> {
  return cachedQuery(`web-support:${JSON.stringify(params)}`, async () => {
    const values: unknown[] = [];
    const bind = (value: unknown) => {
      values.push(value);
      return `$${values.length}`;
    };

    let where = '';
    if (params.q) {
      const pattern = bind(likePattern(params.q));
      where = `where (m.message ilike ${pattern} escape '\\'
                 or m.email ilike ${pattern} escape '\\'
                 or m.name ilike ${pattern} escape '\\')`;
    }
    const limit = bind(PAGE_SIZE);
    const offset = bind((params.page - 1) * PAGE_SIZE);

    const result = await readOnlyWeb(async (query, { timeZone }): Promise<WebSupportMessages> => {
      if (!(await tableExists(query, 'public.support_messages', 'web'))) {
        return { status: 'missing-table' };
      }

      const [row] = await query<{
        rows: WebSupportMessageRow[];
        total: number;
        last_week: number;
      }>(
        `with filtered as (
           select m.id, m.name, m.email, m.category, m.message, m.source, m.country, m.created_at
             from public.support_messages m
             ${where}
         ),
         paged as (
           select * from filtered
           order by created_at desc
           limit ${limit} offset ${offset}
         )
         select
           (select coalesce(jsonb_agg(paged order by paged.created_at desc), '[]'::jsonb) from paged) as rows,
           (select count(*)::int from filtered) as total,
           (select count(*)::int from public.support_messages where created_at >= now() - interval '7 days') as last_week`,
        values,
      );

      return {
        status: 'ok',
        timeZone,
        generatedAt: new Date().toISOString(),
        rows: (row?.rows ?? []).map((r) => ({ ...r, created_at: toIso(r.created_at) })),
        total: row?.total ?? 0,
        lastWeek: row?.last_week ?? 0,
        pageSize: PAGE_SIZE,
      };
    });
    return result ?? { status: 'unconfigured' };
  });
}

// ---------------------------------------------------------------------------
// User data (what she shared)
// ---------------------------------------------------------------------------

export interface UserData {
  timeZone: string;
  generatedAt: string;
  pageSize: number;
  header: {
    id: string;
    email: string | null;
    name: string | null;
    plan: PlanStatus;
    onboarding_completed_at: string | null;
  };
  answers: Paged<{
    id: string;
    screen_id: string;
    answer: unknown;
    skipped: boolean;
    created_at: string;
  }>;
  profile: {
    name: string | null;
    pronoun: string | null;
    feeling: string | null;
    values: string[] | null;
    struggle: string | null;
    self_description: string | null;
    dream_home: string | null;
    dream_city: string | null;
    free_text_note: string | null;
    arrival_time: string | null;
    timezone: string | null;
  } | null;
  people: {
    id: string;
    name: string;
    descriptor: string | null;
    active: boolean;
    created_at: string;
  }[];
  memories: Paged<{
    id: string;
    content: string;
    verbatim: string | null;
    emotional_weight: number;
    use_count: number;
    excluded: boolean;
    expires_at: string | null;
    last_used_at: string | null;
    created_at: string;
  }>;
  phrases: { phrase: string; use_count: number }[];
  neverInclude: string[];
  gratitude: Paged<{
    id: string;
    entry: string;
    prompt_shown: string | null;
    entry_date: string;
    created_at: string;
  }>;
  moments: Paged<{
    id: string;
    type: string;
    status: string;
    title: string | null;
    body: string | null;
    desire_text: string | null;
    duration_ms: number | null;
    favorited_at: string | null;
    created_at: string;
  }>;
  affirmations: Paged<{
    id: string;
    text: string;
    kind: string;
    goal_area: string | null;
    why_line: string | null;
    revealed_at: string | null;
    saved_at: string | null;
    created_at: string;
  }>;
}

type Rows<T> = T extends Paged<infer R> ? R[] : never;

export async function getUserData(
  id: string,
  pages: UserDataPages = { answers: 1, memories: 1, gratitude: 1, affirmations: 1, moments: 1 },
): Promise<UserData | null> {
  if (!isUuid(id)) return null;

  return cachedQuery(`user-data:${id}:${JSON.stringify(pages)}`, () =>
    readOnly(async (query, { timeZone }) => {
      const [row] = await query<{
        header: UserData['header'] | null;
        profile: UserData['profile'];
        answers: Rows<UserData['answers']>;
        answers_total: number;
        people: UserData['people'];
        memories: Rows<UserData['memories']>;
        memories_total: number;
        phrases: UserData['phrases'];
        never_include: string[];
        gratitude: Rows<UserData['gratitude']>;
        gratitude_total: number;
        moments: Rows<UserData['moments']>;
        moments_total: number;
        affirmations: Rows<UserData['affirmations']>;
        affirmations_total: number;
      }>(
        `with header_row as (
         select u.id, u.email::text as email, p.name, p.onboarding_completed_at, ${PLAN_SQL} as plan
         from auth.users u
         left join public.profiles p on p.user_id = u.id
         left join public.subscription_state s on s.user_id = u.id
         where u.id = $1::uuid
       ),
       profile_row as (
         select name, pronoun, feeling, values, struggle, self_description, dream_home, dream_city,
                free_text_note, arrival_time::text as arrival_time, timezone
         from public.profiles where user_id = $1::uuid
       ),
       answer_rows as (
         select id, screen_id, answer, skipped, created_at
         from public.onboarding_answers where user_id = $1::uuid
         order by created_at desc, id desc limit $2 offset $3
       ),
       people_rows as (
         select id, name, descriptor, active, created_at
         from public.people where user_id = $1::uuid order by active desc, created_at
       ),
       memory_rows as (
         select id, content, verbatim, emotional_weight, use_count, excluded, expires_at,
                last_used_at, created_at
         from public.memory_items where user_id = $1::uuid and deleted_at is null
         order by created_at desc, id desc limit $2 offset $4
       ),
       phrase_rows as (
         select phrase, use_count from public.exact_phrases
         where user_id = $1::uuid order by created_at
       ),
       never_rows as (
         select term from public.never_include where user_id = $1::uuid order by created_at
       ),
       gratitude_rows as (
         select id, entry, prompt_shown, entry_date::text as entry_date, created_at
         from public.gratitude_entries where user_id = $1::uuid
         order by entry_date desc, created_at desc, id desc limit $2 offset $5
       ),
       moment_rows as (
         select id, type::text as type, status::text as status, title, body, desire_text,
                duration_ms, favorited_at, created_at
         from public.moments where user_id = $1::uuid and status <> 'replaced'
         order by created_at desc, id desc limit $2 offset $7
       ),
       affirmation_rows as (
         select id, text, kind::text as kind, goal_area, why_line, revealed_at, saved_at, created_at
         from public.affirmations
         where user_id = $1::uuid and (revealed_at is not null or saved_at is not null)
         order by (saved_at is null), coalesce(saved_at, revealed_at) desc, id desc
         limit $2 offset $6
       )
       select
         (select row_to_json(header_row) from header_row) as header,
         (select row_to_json(profile_row) from profile_row) as profile,
         (select coalesce(jsonb_agg(answer_rows order by answer_rows.created_at desc, answer_rows.id desc), '[]'::jsonb) from answer_rows) as answers,
         (select count(*)::int from public.onboarding_answers where user_id = $1::uuid) as answers_total,
         (select coalesce(jsonb_agg(people_rows order by people_rows.active desc, people_rows.created_at), '[]'::jsonb) from people_rows) as people,
         (select coalesce(jsonb_agg(memory_rows order by memory_rows.created_at desc, memory_rows.id desc), '[]'::jsonb) from memory_rows) as memories,
         (select count(*)::int from public.memory_items where user_id = $1::uuid and deleted_at is null) as memories_total,
         (select coalesce(jsonb_agg(phrase_rows), '[]'::jsonb) from phrase_rows) as phrases,
         (select coalesce(jsonb_agg(never_rows.term), '[]'::jsonb) from never_rows) as never_include,
         (select coalesce(jsonb_agg(gratitude_rows order by gratitude_rows.entry_date desc, gratitude_rows.created_at desc, gratitude_rows.id desc), '[]'::jsonb) from gratitude_rows) as gratitude,
         (select count(*)::int from public.gratitude_entries where user_id = $1::uuid) as gratitude_total,
         (select coalesce(jsonb_agg(moment_rows order by moment_rows.created_at desc, moment_rows.id desc), '[]'::jsonb) from moment_rows) as moments,
         (select count(*)::int from public.moments where user_id = $1::uuid and status <> 'replaced') as moments_total,
         (select coalesce(jsonb_agg(affirmation_rows order by (affirmation_rows.saved_at is null), coalesce(affirmation_rows.saved_at, affirmation_rows.revealed_at) desc, affirmation_rows.id desc), '[]'::jsonb) from affirmation_rows) as affirmations,
         (select count(*)::int from public.affirmations
           where user_id = $1::uuid and (revealed_at is not null or saved_at is not null)) as affirmations_total`,
        [
          id,
          PAGE_SIZE,
          pageOffset(pages.answers),
          pageOffset(pages.memories),
          pageOffset(pages.gratitude),
          pageOffset(pages.affirmations),
          pageOffset(pages.moments),
        ],
      );

      if (!row?.header) return null;

      return {
        timeZone,
        generatedAt: new Date().toISOString(),
        pageSize: PAGE_SIZE,
        header: {
          ...row.header,
          onboarding_completed_at: toIso(row.header.onboarding_completed_at),
        },
        answers: {
          total: row.answers_total ?? 0,
          rows: (row.answers ?? []).map((a) => ({ ...a, created_at: toIso(a.created_at) })),
        },
        profile: row.profile ?? null,
        people: (row.people ?? []).map((p) => ({ ...p, created_at: toIso(p.created_at) })),
        memories: {
          total: row.memories_total ?? 0,
          rows: (row.memories ?? []).map((m) => ({
            ...m,
            expires_at: toIso(m.expires_at),
            last_used_at: toIso(m.last_used_at),
            created_at: toIso(m.created_at),
          })),
        },
        phrases: row.phrases ?? [],
        neverInclude: row.never_include ?? [],
        gratitude: {
          total: row.gratitude_total ?? 0,
          rows: (row.gratitude ?? []).map((g) => ({ ...g, created_at: toIso(g.created_at) })),
        },
        moments: {
          total: row.moments_total ?? 0,
          rows: (row.moments ?? []).map((m) => ({
            ...m,
            favorited_at: toIso(m.favorited_at),
            created_at: toIso(m.created_at),
          })),
        },
        affirmations: {
          total: row.affirmations_total ?? 0,
          rows: (row.affirmations ?? []).map((a) => ({
            ...a,
            revealed_at: toIso(a.revealed_at),
            saved_at: toIso(a.saved_at),
            created_at: toIso(a.created_at),
          })),
        },
      };
    }),
  );
}

// ---------------------------------------------------------------------------
// AI usage (#37): LLM tokens, cost and failures from llm_usage (#32)
// ---------------------------------------------------------------------------

/**
 * A user who is not a customer: internal account or store sandbox purchase —
 * a team account stays out here even when its own subscription is real and paid,
 * which the plan rule (plan.ts) shows as Premium. Over a uuid column expression.
 */
function testAccountSql(userCol: string): string {
  return `(exists (select 1 from public.internal_accounts ia where ia.user_id = ${userCol})
        or exists (select 1 from public.subscription_state ts where ts.user_id = ${userCol} and ts.is_sandbox))`;
}

/** numeric / bigint arrive as strings from jsonb or pg; null stays null. */
function num(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value ?? 0);
  return Number.isFinite(n) ? n : 0;
}

function numOrNull(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

export interface AiTotals {
  calls: number;
  failed: number;
  input: number;
  cached: number;
  cacheWrite: number;
  output: number;
  reasoning: number;
  total: number;
  cost: number;
  avgLatencyMs: number | null;
}

export interface AiBreakdownRow {
  key: string;
  calls: number;
  failed: number;
  input: number;
  cached: number;
  output: number;
  reasoning: number;
  cost: number;
  /** Successful calls only: failures are listed separately. */
  p50Ms: number | null;
  p95Ms: number | null;
}

export interface AiFailure {
  id: string;
  at: string;
  artifact: string;
  model: string;
  error_code: string | null;
  latency_ms: number;
  user_id: string | null;
}

export interface AiTopUser {
  user_id: string;
  email: string | null;
  name: string | null;
  is_test: boolean;
  calls: number;
  tokens: number;
  cost: number;
}

export interface AiUsage {
  available: true;
  generatedAt: string;
  params: AiUsageParams;
  totals: AiTotals;
  /** Distinct active people in the range (test accounts per the toggle). */
  activeUsers: number;
  /** Cost of calls for those same people (and deleted accounts), for cost per active user. */
  scopedCost: number;
  dailyCost: DailyArtifactCost[];
  dailyTokens: DailyTokens[];
  byArtifact: AiBreakdownRow[];
  byModel: AiBreakdownRow[];
  errorCodes: { code: string; calls: number }[];
  recentFailures: AiFailure[];
  topUsers: AiTopUser[];
  unpriced: { model: string; calls: number }[];
  /** Artifacts and models seen in the last 90 days, for the filter menus. */
  options: { artifacts: string[]; models: string[] };
}

export type AiUsageResult = AiUsage | { available: false };

const LLM_USAGE_TABLE = 'public.llm_usage';

/**
 * Everything on the AI usage page, in one read-only snapshot. Range totals
 * and charts come from `llm_usage_daily`; percentiles, failures and per-user
 * numbers from `llm_usage` (indexed on created_at, user_id, artifact).
 * `{ available: false }` before migration 20261126010000 is applied.
 */
export async function getAiUsage(params: AiUsageParams): Promise<AiUsageResult> {
  return cachedQuery(`ai-usage:${JSON.stringify(params)}`, () =>
    readOnly(async (query): Promise<AiUsageResult> => {
      if (!(await tableExists(query, LLM_USAGE_TABLE))) return { available: false };

      const artifact = params.artifact === 'all' ? null : params.artifact;
      const model = params.model === 'all' ? null : params.model;
      // $1 from, $2 to (inclusive UTC days), $3 artifact, $4 model.
      const base = [params.from, params.to, artifact, model];
      const viewWhere = `v.day_utc between $1::date and $2::date
        and ($3::text is null or v.artifact = $3) and ($4::text is null or v.model = $4)`;
      const rowWhere = `u.created_at >= $1::date::timestamptz and u.created_at < ($2::date + 1)::timestamptz
        and ($3::text is null or u.artifact = $3) and ($4::text is null or u.model = $4)`;
      const notTest = params.includeInternal ? 'true' : `not ${testAccountSql('u.user_id')}`;

      const sums = `sum(v.calls)::bigint as calls, sum(v.failed_calls)::bigint as failed,
        sum(v.input_tokens)::bigint as input, sum(v.cached_input_tokens)::bigint as cached,
        sum(v.cache_write_tokens)::bigint as cache_write, sum(v.output_tokens)::bigint as output,
        sum(v.reasoning_tokens)::bigint as reasoning, sum(v.total_tokens)::bigint as total,
        coalesce(sum(v.cost_usd), 0)::float8 as cost,
        (sum(v.avg_latency_ms::numeric * v.calls) / nullif(sum(v.calls), 0))::float8 as avg_latency_ms`;

      const [totalsRow] = await query<Record<string, unknown>>(
        `select ${sums} from public.llm_usage_daily v where ${viewWhere}`,
        base,
      );

      const dailyCost = await query<{ day: string; artifact: string; cost: number }>(
        `select to_char(v.day_utc, 'YYYY-MM-DD') as day, v.artifact, coalesce(sum(v.cost_usd), 0)::float8 as cost
           from public.llm_usage_daily v where ${viewWhere} group by 1, 2`,
        base,
      );

      const dailyTokens = await query<Record<string, unknown>>(
        `select to_char(v.day_utc, 'YYYY-MM-DD') as day, sum(v.input_tokens)::bigint as input,
                sum(v.cached_input_tokens)::bigint as cached, sum(v.output_tokens)::bigint as output,
                sum(v.reasoning_tokens)::bigint as reasoning
           from public.llm_usage_daily v where ${viewWhere} group by 1`,
        base,
      );

      const breakdown = async (column: 'artifact' | 'model'): Promise<AiBreakdownRow[]> => {
        const rows = await query<Record<string, unknown>>(
          `with sums as (
             select v.${column} as key, ${sums}
               from public.llm_usage_daily v where ${viewWhere} group by 1
           ),
           lat as (
             select u.${column} as key,
                    percentile_cont(0.5) within group (order by u.latency_ms)::float8 as p50,
                    percentile_cont(0.95) within group (order by u.latency_ms)::float8 as p95
               from public.llm_usage u where ${rowWhere} and u.status = 'ok' group by 1
           )
           select sums.*, lat.p50, lat.p95 from sums left join lat using (key)
            order by sums.cost desc, sums.calls desc`,
          base,
        );
        return rows.map((r) => ({
          key: String(r.key),
          calls: num(r.calls),
          failed: num(r.failed),
          input: num(r.input),
          cached: num(r.cached),
          output: num(r.output),
          reasoning: num(r.reasoning),
          cost: num(r.cost),
          p50Ms: numOrNull(r.p50),
          p95Ms: numOrNull(r.p95),
        }));
      };
      const byArtifact = await breakdown('artifact');
      const byModel = await breakdown('model');

      const errorCodes = await query<{ code: string; calls: number }>(
        `select coalesce(u.error_code, 'unknown') as code, count(*)::int as calls
           from public.llm_usage u where ${rowWhere} and u.status = 'error'
          group by 1 order by 2 desc, 1`,
        base,
      );

      const recentFailures = (
        await query<AiFailure>(
          `select u.id::text as id, u.created_at as at, u.artifact, u.model, u.error_code,
                  u.latency_ms, u.user_id::text as user_id
             from public.llm_usage u where ${rowWhere} and u.status = 'error'
            order by u.created_at desc limit 25`,
          base,
        )
      ).map((f) => ({ ...f, at: toIso(f.at) }));

      const topUsers = (
        await query<Record<string, unknown>>(
          `select u.user_id::text as user_id, au.email::text as email, p.name,
                  ${testAccountSql('u.user_id')} as is_test,
                  count(*)::int as calls, coalesce(sum(u.total_tokens), 0)::bigint as tokens,
                  coalesce(sum(u.cost_usd), 0)::float8 as cost
             from public.llm_usage u
             left join auth.users au on au.id = u.user_id
             left join public.profiles p on p.user_id = u.user_id
            where ${rowWhere} and u.user_id is not null and ${notTest}
            group by u.user_id, au.email, p.name
            order by cost desc, calls desc
            limit 10`,
          base,
        )
      ).map((r) => ({
        user_id: String(r.user_id),
        email: (r.email as string | null) ?? null,
        name: (r.name as string | null) ?? null,
        is_test: Boolean(r.is_test),
        calls: num(r.calls),
        tokens: num(r.tokens),
        cost: num(r.cost),
      }));

      const unpriced = await query<{ model: string; calls: number }>(
        `select u.model, count(*)::int as calls
           from public.llm_usage u where ${rowWhere} and u.cost_usd is null
          group by 1 order by 2 desc`,
        base,
      );

      // Active people in the range, by the dashboard's activity definition,
      // and the LLM cost of those same people. Calls for deleted accounts
      // (user_id null) are real spend and count in the cost.
      const activity = activityUnionSql({ sinceParam: 5, includeSystem: false });
      const [scoped] = await query<{ active_users: number; scoped_cost: number }>(
        `with active as (
           select distinct a.user_id
             from (${activity}) a
             join auth.users au on au.id = a.user_id
            where a.at < ($2::date + 1)::timestamptz
              and ${params.includeInternal ? 'true' : `not ${testAccountSql('a.user_id')}`}
         )
         select (select count(*)::int from active) as active_users,
                (select coalesce(sum(u.cost_usd), 0)::float8 from public.llm_usage u
                  where ${rowWhere} and (u.user_id is null or ${notTest})) as scoped_cost`,
        [...base, `${params.from}T00:00:00Z`],
      );

      const [options] = await query<{ artifacts: string[] | null; models: string[] | null }>(
        `select array(select distinct artifact from public.llm_usage_daily
                       where day_utc >= current_date - 90 order by 1) as artifacts,
                array(select distinct model from public.llm_usage_daily
                       where day_utc >= current_date - 90 order by 1) as models`,
      );

      return {
        available: true,
        generatedAt: new Date().toISOString(),
        params,
        totals: {
          calls: num(totalsRow?.calls),
          failed: num(totalsRow?.failed),
          input: num(totalsRow?.input),
          cached: num(totalsRow?.cached),
          cacheWrite: num(totalsRow?.cache_write),
          output: num(totalsRow?.output),
          reasoning: num(totalsRow?.reasoning),
          total: num(totalsRow?.total),
          cost: num(totalsRow?.cost),
          avgLatencyMs: numOrNull(totalsRow?.avg_latency_ms),
        },
        activeUsers: scoped?.active_users ?? 0,
        scopedCost: num(scoped?.scoped_cost),
        dailyCost: dailyCost.map((r) => ({ day: r.day, artifact: r.artifact, cost: num(r.cost) })),
        dailyTokens: dailyTokens.map((r) => ({
          day: String(r.day),
          input: num(r.input),
          cached: num(r.cached),
          output: num(r.output),
          reasoning: num(r.reasoning),
        })),
        byArtifact,
        byModel,
        errorCodes,
        recentFailures,
        topUsers,
        unpriced,
        options: { artifacts: options?.artifacts ?? [], models: options?.models ?? [] },
      };
    }),
  );
}

export interface TtsBreakdownRow {
  key: string;
  calls: number;
  characters: number;
  credits: number;
  errors: number;
  fallbacks: number;
  p50Ms: number | null;
}

export interface TtsError {
  id: string;
  at: string;
  voice_key: string | null;
  provider: string;
  model: string | null;
  error_code: string | null;
}

export interface TtsUsage {
  available: true;
  totals: {
    calls: number;
    characters: number;
    credits: number;
    errors: number;
    fallbacks: number;
    p50Ms: number | null;
  };
  byVoice: TtsBreakdownRow[];
  byProvider: TtsBreakdownRow[];
  recentErrors: TtsError[];
}

export type TtsUsageResult = TtsUsage | { available: false };

/**
 * The "Voice (TTS)" section of the AI usage page, for the same UTC day range:
 * calls, credits and fallbacks by voice and by provider, from `voice_usage`
 * (the one voice log; the Voice & storage page reads it for cost). Its own
 * read-only transaction, and it reports "not available" until migration
 * 20261130020000 has added the voice-choice columns, so a database that is
 * behind can't poison the page's main snapshot.
 */
export async function getTtsUsage(params: AiUsageParams): Promise<TtsUsageResult> {
  return cachedQuery(
    `tts-usage:${params.from}:${params.to}:${params.includeInternal}`,
    async () => {
      try {
        return await readOnly(async (query): Promise<TtsUsageResult> => {
          const [ready] = await query<{ ok: boolean }>(
            `select exists (
               select 1 from information_schema.columns
                where table_schema = 'public' and table_name = 'voice_usage'
                  and column_name = 'fallback'
             ) as ok`,
          );
          if (!ready?.ok) return { available: false };
          // $1 from, $2 to (inclusive UTC days). Deleted accounts (user_id null) are real spend.
          const where = `t.created_at >= $1::date::timestamptz and t.created_at < ($2::date + 1)::timestamptz
          and (t.user_id is null or ${params.includeInternal ? 'true' : `not ${testAccountSql('t.user_id')}`})`;
          const args = [params.from, params.to];
          const sums = `count(*)::bigint as calls, coalesce(sum(t.characters), 0)::bigint as characters,
          coalesce(sum(t.credits), 0)::float8 as credits,
          count(*) filter (where t.status = 'error')::bigint as errors,
          count(*) filter (where t.fallback)::bigint as fallbacks,
          percentile_cont(0.5) within group (order by t.latency_ms)
            filter (where t.status = 'ok')::float8 as p50`;

          const [totals] = await query<Record<string, unknown>>(
            `select ${sums} from public.voice_usage t where ${where}`,
            args,
          );

          const breakdown = async (keyExpr: string): Promise<TtsBreakdownRow[]> =>
            (
              await query<Record<string, unknown>>(
                `select ${keyExpr} as key, ${sums}
                 from public.voice_usage t where ${where}
                group by 1 order by calls desc, 1 limit 50`,
                args,
              )
            ).map((r) => ({
              key: String(r.key),
              calls: num(r.calls),
              characters: num(r.characters),
              credits: num(r.credits),
              errors: num(r.errors),
              fallbacks: num(r.fallbacks),
              p50Ms: numOrNull(r.p50),
            }));
          const byVoice = await breakdown(`coalesce(t.voice_key, 'none')`);
          const byProvider = await breakdown(`t.provider || ' / ' || coalesce(t.model, '?')`);

          const recentErrors = (
            await query<TtsError>(
              `select t.id::text as id, t.created_at as at, t.voice_key, t.provider, t.model, t.error_code
               from public.voice_usage t where ${where} and t.status = 'error'
              order by t.created_at desc limit 20`,
              args,
            )
          ).map((e) => ({ ...e, at: toIso(e.at) }));

          return {
            available: true,
            totals: {
              calls: num(totals?.calls),
              characters: num(totals?.characters),
              credits: num(totals?.credits),
              errors: num(totals?.errors),
              fallbacks: num(totals?.fallbacks),
              p50Ms: numOrNull(totals?.p50),
            },
            byVoice,
            byProvider,
            recentErrors,
          };
        });
      } catch (error) {
        if ((error as { code?: string } | null)?.code === '42P01') return { available: false };
        throw error;
      }
    },
  );
}

export interface AiCostSummary {
  today: number;
  yesterday: number;
  last7d: number;
  calls7d: number;
  failed7d: number;
  /** Customers only (test accounts left out), last 7 UTC days. */
  costPerActiveUser7d: number | null;
  activeUsers7d: number;
}

/** The overview card. Null before the llm_usage migration is applied. */
export async function getAiCostSummary(): Promise<AiCostSummary | null> {
  return cachedQuery('ai-cost-summary', () =>
    readOnly(async (query) => {
      if (!(await tableExists(query, LLM_USAGE_TABLE))) return null;
      const today = new Date().toISOString().slice(0, 10);
      const from7 = new Date(Date.now() - 6 * 86_400_000).toISOString().slice(0, 10);
      const activity = activityUnionSql({ sinceParam: 1, includeSystem: false });
      const [row] = await query<Record<string, unknown>>(
        `with active as (
           select distinct a.user_id from (${activity}) a
             join auth.users au on au.id = a.user_id
            where not ${testAccountSql('a.user_id')}
         )
         select
           (select coalesce(sum(cost_usd), 0)::float8 from public.llm_usage_daily where day_utc = $2::date) as today,
           (select coalesce(sum(cost_usd), 0)::float8 from public.llm_usage_daily where day_utc = $2::date - 1) as yesterday,
           (select coalesce(sum(cost_usd), 0)::float8 from public.llm_usage_daily where day_utc >= $3::date) as last7d,
           (select coalesce(sum(calls), 0)::int from public.llm_usage_daily where day_utc >= $3::date) as calls7d,
           (select coalesce(sum(failed_calls), 0)::int from public.llm_usage_daily where day_utc >= $3::date) as failed7d,
           (select count(*)::int from active) as active_users,
           (select coalesce(sum(u.cost_usd), 0)::float8 from public.llm_usage u
             where u.created_at >= $3::date::timestamptz
               and (u.user_id is null or not ${testAccountSql('u.user_id')})) as scoped_cost`,
        [`${from7}T00:00:00Z`, today, from7],
      );
      const activeUsers = num(row?.active_users);
      return {
        today: num(row?.today),
        yesterday: num(row?.yesterday),
        last7d: num(row?.last7d),
        calls7d: num(row?.calls7d),
        failed7d: num(row?.failed7d),
        activeUsers7d: activeUsers,
        costPerActiveUser7d: activeUsers > 0 ? num(row?.scoped_cost) / activeUsers : null,
      };
    }),
  );
}

export interface UserAiCall {
  id: string;
  at: string;
  artifact: string;
  model: string;
  job_id: string | null;
  input_tokens: number;
  output_tokens: number;
  total_tokens: number;
  cost_usd: number | null;
  latency_ms: number;
  status: string;
  error_code: string | null;
}

export interface UserAiTotals {
  calls: number;
  failed: number;
  tokens: number;
  cost: number;
}

export interface UserAiUsage {
  lifetime: UserAiTotals;
  last30d: UserAiTotals;
  recent: UserAiCall[];
}

/** One user's LLM usage for the user page. Null before the migration. */
export async function getUserAiUsage(id: string): Promise<UserAiUsage | null> {
  if (!isUuid(id)) return null;
  return cachedQuery(`user-ai:${id}`, () =>
    readOnly(async (query) => {
      if (!(await tableExists(query, LLM_USAGE_TABLE))) return null;
      const [row] = await query<{
        lifetime: Record<string, unknown>;
        last30d: Record<string, unknown>;
      }>(
        `select
           (select json_build_object('calls', count(*), 'failed', count(*) filter (where status = 'error'),
                   'tokens', coalesce(sum(total_tokens), 0), 'cost', coalesce(sum(cost_usd), 0))
              from public.llm_usage where user_id = $1::uuid) as lifetime,
           (select json_build_object('calls', count(*), 'failed', count(*) filter (where status = 'error'),
                   'tokens', coalesce(sum(total_tokens), 0), 'cost', coalesce(sum(cost_usd), 0))
              from public.llm_usage where user_id = $1::uuid and created_at >= now() - interval '30 days') as last30d`,
        [id],
      );
      const totals = (t: Record<string, unknown> | undefined): UserAiTotals => ({
        calls: num(t?.calls),
        failed: num(t?.failed),
        tokens: num(t?.tokens),
        cost: num(t?.cost),
      });
      const recent = await query<Record<string, unknown>>(
        `select id::text as id, created_at as at, artifact, model, job_id::text as job_id,
                input_tokens, output_tokens, total_tokens, cost_usd::float8 as cost_usd,
                latency_ms, status, error_code
           from public.llm_usage where user_id = $1::uuid
          order by created_at desc limit 20`,
        [id],
      );
      return {
        lifetime: totals(row?.lifetime),
        last30d: totals(row?.last30d),
        recent: recent.map((r) => ({
          id: String(r.id),
          at: toIso(String(r.at)),
          artifact: String(r.artifact),
          model: String(r.model),
          job_id: (r.job_id as string | null) ?? null,
          input_tokens: num(r.input_tokens),
          output_tokens: num(r.output_tokens),
          total_tokens: num(r.total_tokens),
          cost_usd: numOrNull(r.cost_usd),
          latency_ms: num(r.latency_ms),
          status: String(r.status),
          error_code: (r.error_code as string | null) ?? null,
        })),
      };
    }),
  );
}

export interface UserVoiceCall {
  id: string;
  at: string;
  artifact: string;
  provider: string;
  model: string | null;
  voice_key: string | null;
  characters: number;
  credits: number | null;
  audio_ms: number | null;
  cost_usd: number | null;
  latency_ms: number;
  status: string;
  error_code: string | null;
  fallback: boolean;
}

export interface UserVoiceTotals {
  calls: number;
  failed: number;
  characters: number;
  credits: number;
  cost: number;
}

export interface UserVoiceUsage {
  lifetime: UserVoiceTotals;
  last30d: UserVoiceTotals;
  recent: UserVoiceCall[];
}

/**
 * One user's text-to-speech calls (ElevenLabs, or OpenAI as a fallback) for
 * the user page, the voice twin of getUserAiUsage. Null before voice_usage exists.
 */
export async function getUserVoiceUsage(id: string): Promise<UserVoiceUsage | null> {
  if (!isUuid(id)) return null;
  return cachedQuery(`user-voice:${id}`, () =>
    readOnly(async (query) => {
      if (!(await tableExists(query, 'public.voice_usage'))) return null;
      const sums = `json_build_object('calls', count(*), 'failed', count(*) filter (where status = 'error'),
                     'characters', coalesce(sum(characters), 0), 'credits', coalesce(sum(credits), 0),
                     'cost', coalesce(sum(cost_usd), 0))`;
      const [row] = await query<{
        lifetime: Record<string, unknown>;
        last30d: Record<string, unknown>;
      }>(
        `select
           (select ${sums} from public.voice_usage where user_id = $1::uuid) as lifetime,
           (select ${sums} from public.voice_usage
             where user_id = $1::uuid and created_at >= now() - interval '30 days') as last30d`,
        [id],
      );
      const totals = (t: Record<string, unknown> | undefined): UserVoiceTotals => ({
        calls: num(t?.calls),
        failed: num(t?.failed),
        characters: num(t?.characters),
        credits: num(t?.credits),
        cost: num(t?.cost),
      });
      const recent = await query<Record<string, unknown>>(
        `select id::text as id, created_at as at, artifact, provider, model, voice_key,
                characters, credits, audio_ms, cost_usd::float8 as cost_usd, latency_ms,
                status, error_code, coalesce(fallback, false) as fallback
           from public.voice_usage where user_id = $1::uuid
          order by created_at desc limit 20`,
        [id],
      );
      return {
        lifetime: totals(row?.lifetime),
        last30d: totals(row?.last30d),
        recent: recent.map((r) => ({
          id: String(r.id),
          at: toIso(String(r.at)),
          artifact: String(r.artifact),
          provider: String(r.provider),
          model: (r.model as string | null) ?? null,
          voice_key: (r.voice_key as string | null) ?? null,
          characters: num(r.characters),
          credits: numOrNull(r.credits),
          audio_ms: numOrNull(r.audio_ms),
          cost_usd: numOrNull(r.cost_usd),
          latency_ms: num(r.latency_ms),
          status: String(r.status),
          error_code: (r.error_code as string | null) ?? null,
          fallback: Boolean(r.fallback),
        })),
      };
    }),
  );
}

// ---------------------------------------------------------------------------
// Subscriptions (#28, item 2)
// ---------------------------------------------------------------------------

export interface SubscriptionRow {
  user_id: string;
  email: string | null;
  name: string | null;
  plan: PlanStatus;
  product_id: string | null;
  period_type: string | null;
  expires_at: string | null;
  will_renew: boolean;
  last_event: string | null;
  last_event_at: string | null;
  lapsed_at: string | null;
  is_sandbox: boolean;
  /** Listed in `internal_accounts`: someone on the team. */
  is_internal: boolean;
  rc_app_user_id: string | null;
  /** `subscription_state.store`: 'razorpay' or null (the stores through RevenueCat). */
  store: 'razorpay' | null;
}

export type SubscriptionCounts = Record<SubSegment, number>;

export interface ProductCount {
  product_id: string | null;
  trial: number;
  premium: number;
  renewing: number;
}

export interface Subscriptions {
  timeZone: string;
  generatedAt: string;
  pageSize: number;
  counts: SubscriptionCounts;
  products: ProductCount[];
  rows: SubscriptionRow[];
  total: number;
}

/** One row per account with a subscription record, its plan worked out like the rest of the panel. */
const SUBSCRIPTION_ROWS_CTE = `sub_rows as (
  select s.user_id, u.email::text as email, p.name, ${PLAN_SQL} as plan,
         s.product_id, s.period_type::text as period_type, s.expires_at, s.will_renew,
         s.last_event, s.last_event_at, s.lapsed_at, s.is_sandbox, s.rc_app_user_id, s.updated_at,
         exists (select 1 from public.internal_accounts ia where ia.user_id = s.user_id) as is_internal,
         -- through to_jsonb: a database before the Razorpay migration has no store column
         to_jsonb(s) ->> 'store' as store
    from public.subscription_state s
    join auth.users u on u.id = s.user_id
    left join public.profiles p on p.user_id = s.user_id
)`;

export async function getSubscriptions(params: SubscriptionParams): Promise<Subscriptions> {
  return cachedQuery(`subscriptions:${JSON.stringify(params)}`, () =>
    readOnly(async (query, { timeZone }) => {
      const [countRow] = await query<SubscriptionCounts>(
        `with ${SUBSCRIPTION_ROWS_CTE}
         select ${SUB_SEGMENTS.map(
           (segment) => `count(*) filter (where ${SEGMENT_SQL[segment]})::int as ${segment}`,
         ).join(',\n                ')}
           from sub_rows r`,
      );

      const products = await query<ProductCount>(
        `with ${SUBSCRIPTION_ROWS_CTE}
         select r.product_id,
                count(*) filter (where r.plan = 'trial')::int as trial,
                count(*) filter (where r.plan = 'premium')::int as premium,
                count(*) filter (where r.plan in ('premium', 'trial') and r.will_renew)::int as renewing
           from sub_rows r
          where r.plan in ('premium', 'trial')
          group by r.product_id
          order by count(*) desc, r.product_id nulls last`,
      );

      const offset = pageOffset(params.page);
      const rows = await query<SubscriptionRow & { total: number }>(
        `with ${SUBSCRIPTION_ROWS_CTE}
         select r.user_id, r.email, r.name, r.plan, r.product_id, r.period_type, r.expires_at,
                r.will_renew, r.last_event, r.last_event_at, r.lapsed_at, r.is_sandbox,
                r.is_internal,
                r.rc_app_user_id, r.store, count(*) over ()::int as total
           from sub_rows r
          where ${SEGMENT_SQL[params.segment]}
          order by ${SEGMENT_ORDER_SQL[params.segment]}
          limit $1 offset $2`,
        [PAGE_SIZE, offset],
      );

      const counts =
        countRow ?? (Object.fromEntries(SUB_SEGMENTS.map((s) => [s, 0])) as SubscriptionCounts);
      return {
        timeZone,
        generatedAt: new Date().toISOString(),
        pageSize: PAGE_SIZE,
        counts,
        products,
        // An offset past the end still knows the total from the segment count.
        total: rows[0]?.total ?? counts[params.segment] ?? 0,
        rows: rows.map(({ total: _total, ...row }) => ({
          ...row,
          expires_at: toIso(row.expires_at),
          last_event_at: toIso(row.last_event_at),
          lapsed_at: toIso(row.lapsed_at),
        })),
      };
    }),
  );
}

// ---------------------------------------------------------------------------
// Generation jobs (#28, item 3)
// ---------------------------------------------------------------------------

export interface JobTotals {
  total: number;
  succeeded: number;
  failed: number;
  in_flight: number;
  stuck_now: number;
  p50_ms: number | null;
  p95_ms: number | null;
  avg_attempts: number | null;
}

export interface JobArtifactRow {
  artifact: string;
  total: number;
  succeeded: number;
  failed: number;
  p50_ms: number | null;
  p95_ms: number | null;
}

export interface JobErrorRow {
  kind: string;
  jobs: number;
  users: number;
  last_at: string;
}

export interface FirstMomentProblem {
  user_id: string;
  email: string | null;
  name: string | null;
  artifact: string;
  status: string;
  error: string | null;
  created_at: string;
  stuck: boolean;
}

export interface JobListRow {
  id: string;
  user_id: string;
  email: string | null;
  name: string | null;
  artifact: string;
  status: string;
  attempt: number;
  error: string | null;
  latency_ms: number | null;
  created_at: string;
  finished_at: string | null;
  stuck: boolean;
  /** The last LLM call's error code for this job (#32), when it has one. */
  llm_error: string | null;
}

export interface JobsResult {
  timeZone: string;
  generatedAt: string;
  pageSize: number;
  totals: JobTotals;
  byArtifact: JobArtifactRow[];
  errors: JobErrorRow[];
  firstMomentProblems: FirstMomentProblem[];
  firstMomentProblemCount: number;
  rows: JobListRow[];
  total: number;
}

const STUCK_SQL = `(${JOB_FILTER_SQL.stuck})`;
const ERROR_KIND_SQL = `case when j.error like 'qa:%' then 'qa' else coalesce(j.error, 'unknown') end`;

export async function getJobs(params: JobParams): Promise<JobsResult> {
  return cachedQuery(`jobs:${JSON.stringify(params)}`, () =>
    readOnly(async (query, { timeZone }) => {
      const since = hoursAgo(JOB_RANGE_HOURS[params.range]);
      const artifact = params.artifact === 'all' ? null : params.artifact;
      // $1 since, $2 artifact (null = every artifact), over generation_jobs `j`.
      const scope = `j.created_at >= $1::timestamptz and ($2::text is null or j.artifact::text = $2::text)`;

      const [totals] = await query<JobTotals>(
        `select count(*)::int as total,
                count(*) filter (where j.status = 'succeeded')::int as succeeded,
                count(*) filter (where ${JOB_FILTER_SQL.failed})::int as failed,
                count(*) filter (where ${JOB_FILTER_SQL.in_flight})::int as in_flight,
                (select count(*)::int from public.generation_jobs j
                  where ${STUCK_SQL} and ($2::text is null or j.artifact::text = $2::text)) as stuck_now,
                (percentile_cont(0.5) within group (order by j.latency_ms)
                   filter (where j.status = 'succeeded'))::int as p50_ms,
                (percentile_cont(0.95) within group (order by j.latency_ms)
                   filter (where j.status = 'succeeded'))::int as p95_ms,
                round(avg(j.attempt) filter (where j.finished_at is not null), 2)::float as avg_attempts
           from public.generation_jobs j
          where ${scope}`,
        [since, artifact],
      );

      const byArtifact = await query<JobArtifactRow>(
        `select j.artifact::text as artifact, count(*)::int as total,
                count(*) filter (where j.status = 'succeeded')::int as succeeded,
                count(*) filter (where ${JOB_FILTER_SQL.failed})::int as failed,
                (percentile_cont(0.5) within group (order by j.latency_ms)
                   filter (where j.status = 'succeeded'))::int as p50_ms,
                (percentile_cont(0.95) within group (order by j.latency_ms)
                   filter (where j.status = 'succeeded'))::int as p95_ms
           from public.generation_jobs j
          where ${scope}
          group by j.artifact
          order by count(*) desc, j.artifact`,
        [since, artifact],
      );

      const errors = await query<JobErrorRow>(
        `select ${ERROR_KIND_SQL} as kind, count(*)::int as jobs,
                count(distinct j.user_id)::int as users, max(j.created_at) as last_at
           from public.generation_jobs j
          where ${scope} and ${JOB_FILTER_SQL.failed}
          group by 1
          order by count(*) desc, 1`,
        [since, artifact],
      );

      // Users with no ready moment whose latest job failed or is stuck: their
      // first moment or Letter never arrived (#26, #27). Any time, not the range.
      const problemCte = `latest as (
           select distinct on (j.user_id) j.user_id, j.artifact::text as artifact, j.status::text as status,
                  j.error, j.created_at, ${STUCK_SQL} as stuck
             from public.generation_jobs j
            order by j.user_id, j.created_at desc, j.id desc
         ),
         problems as (
           select l.* from latest l
            where (l.status in ('failed', 'qa_failed') or l.stuck)
              and not exists (select 1 from public.moments m
                               where m.user_id = l.user_id and m.status = 'ready')
         )`;
      const firstMomentProblems = await query<FirstMomentProblem>(
        `with ${problemCte}
         select pr.user_id, u.email::text as email, p.name, pr.artifact, pr.status, pr.error,
                pr.created_at, pr.stuck
           from problems pr
           join auth.users u on u.id = pr.user_id
           left join public.profiles p on p.user_id = pr.user_id
          order by pr.created_at desc, pr.user_id
          limit 20`,
      );
      const [problemCount] = await query<{ n: number }>(
        `with ${problemCte} select count(*)::int as n from problems`,
      );

      const hasLlmUsage = await tableExists(query, 'public.llm_usage');
      const llmError = hasLlmUsage
        ? `(select lu.error_code from public.llm_usage lu
             where lu.job_id = j.id and lu.error_code is not null
             order by lu.created_at desc limit 1)`
        : 'null::text';
      const offset = pageOffset(params.page);
      const rows = await query<JobListRow & { total: number }>(
        `select j.id, j.user_id, u.email::text as email, p.name, j.artifact::text as artifact,
                j.status::text as status, j.attempt, j.error, j.latency_ms, j.created_at,
                j.finished_at, ${STUCK_SQL} as stuck, ${llmError} as llm_error,
                count(*) over ()::int as total
           from public.generation_jobs j
           left join auth.users u on u.id = j.user_id
           left join public.profiles p on p.user_id = j.user_id
          where ${scope} and (${JOB_FILTER_SQL[params.filter]})
          order by j.created_at desc, j.id desc
          limit $3 offset $4`,
        [since, artifact, PAGE_SIZE, offset],
      );

      let total = rows[0]?.total ?? 0;
      if (rows.length === 0 && offset > 0) {
        const [count] = await query<{ total: number }>(
          `select count(*)::int as total from public.generation_jobs j
            where ${scope} and (${JOB_FILTER_SQL[params.filter]})`,
          [since, artifact],
        );
        total = count?.total ?? 0;
      }

      return {
        timeZone,
        generatedAt: new Date().toISOString(),
        pageSize: PAGE_SIZE,
        totals: totals ?? {
          total: 0,
          succeeded: 0,
          failed: 0,
          in_flight: 0,
          stuck_now: 0,
          p50_ms: null,
          p95_ms: null,
          avg_attempts: null,
        },
        byArtifact,
        errors: errors.map((e) => ({ ...e, last_at: toIso(e.last_at) })),
        firstMomentProblems: firstMomentProblems.map((r) => ({
          ...r,
          created_at: toIso(r.created_at),
        })),
        firstMomentProblemCount: problemCount?.n ?? 0,
        total,
        rows: rows.map(({ total: _total, ...row }) => ({
          ...row,
          created_at: toIso(row.created_at),
          finished_at: toIso(row.finished_at),
        })),
      };
    }),
  );
}

// ---------------------------------------------------------------------------
// Notifications (#28, item 5)
// ---------------------------------------------------------------------------

export interface NotificationTotals {
  sent: number;
  opened: number;
  users: number;
}

export interface NotificationKindRow {
  kind: string;
  sent: number;
  opened: number;
  users: number;
  last_sent_at: string;
}

export interface NotificationDay {
  day: string;
  sent: number;
  opened: number;
}

export interface PushHealth {
  /** Signed-in (not anonymous) accounts. */
  accounts: number;
  /** Accounts with at least one active push token. */
  reachable: number;
  /** Accounts with more than one active token (several devices, or a stale one, #56). */
  multi_device: number;
  active_tokens: number;
  /** Tokens switched off after Expo said the app is gone from that device. */
  retired_tokens: number;
  /** Accounts that turned the daily arrival notification off. */
  arrival_off: number;
}

export interface NotificationSendRow {
  id: string;
  user_id: string;
  email: string | null;
  name: string | null;
  kind: string;
  sent_at: string;
  opened_at: string | null;
}

export interface NotificationsResult {
  timeZone: string;
  generatedAt: string;
  pageSize: number;
  totals: NotificationTotals;
  byKind: NotificationKindRow[];
  daily: NotificationDay[];
  health: PushHealth;
  rows: NotificationSendRow[];
  total: number;
}

export async function getNotifications(params: NotificationParams): Promise<NotificationsResult> {
  return cachedQuery(`notifications:${JSON.stringify(params)}`, () =>
    readOnly(async (query, { timeZone }) => {
      const since = hoursAgo(NOTIF_RANGE_DAYS[params.range] * 24);
      const kind = params.kind === 'all' ? null : params.kind;

      const [totals] = await query<NotificationTotals>(
        `select count(*)::int as sent, count(n.opened_at)::int as opened,
                count(distinct n.user_id)::int as users
           from public.notification_sends n
          where n.sent_at >= $1::timestamptz`,
        [since],
      );

      const byKind = await query<NotificationKindRow>(
        `select n.kind, count(*)::int as sent, count(n.opened_at)::int as opened,
                count(distinct n.user_id)::int as users, max(n.sent_at) as last_sent_at
           from public.notification_sends n
          where n.sent_at >= $1::timestamptz
          group by n.kind
          order by count(*) desc, n.kind`,
        [since],
      );

      // Always 30 UTC days, so the chart reads the same whatever the range.
      const daily = await query<NotificationDay>(
        `select to_char((n.sent_at at time zone 'UTC')::date, 'YYYY-MM-DD') as day,
                count(*)::int as sent, count(n.opened_at)::int as opened
           from public.notification_sends n
          where n.sent_at >= (now() at time zone 'UTC')::date - 29
          group by 1
          order by 1`,
      );

      const [health] = await query<PushHealth>(
        `with tokens as (
           select t.user_id, count(*) filter (where t.active)::int as active
             from public.notification_tokens t
            group by t.user_id
         )
         select (select count(*)::int from auth.users u where not coalesce(u.is_anonymous, false)) as accounts,
                (select count(*)::int from tokens where active > 0) as reachable,
                (select count(*)::int from tokens where active > 1) as multi_device,
                (select count(*)::int from public.notification_tokens where active) as active_tokens,
                (select count(*)::int from public.notification_tokens where not active) as retired_tokens,
                (select count(*)::int from public.notification_prefs where not arrival_enabled) as arrival_off`,
      );

      const offset = pageOffset(params.page);
      const rows = await query<NotificationSendRow & { total: number }>(
        `select n.id, n.user_id, u.email::text as email, p.name, n.kind, n.sent_at, n.opened_at,
                count(*) over ()::int as total
           from public.notification_sends n
           left join auth.users u on u.id = n.user_id
           left join public.profiles p on p.user_id = n.user_id
          where n.sent_at >= $1::timestamptz and ($2::text is null or n.kind = $2::text)
          order by n.sent_at desc, n.id desc
          limit $3 offset $4`,
        [since, kind, PAGE_SIZE, offset],
      );

      let total = rows[0]?.total ?? 0;
      if (rows.length === 0 && offset > 0) {
        const [count] = await query<{ total: number }>(
          `select count(*)::int as total from public.notification_sends n
            where n.sent_at >= $1::timestamptz and ($2::text is null or n.kind = $2::text)`,
          [since, kind],
        );
        total = count?.total ?? 0;
      }

      return {
        timeZone,
        generatedAt: new Date().toISOString(),
        pageSize: PAGE_SIZE,
        totals: totals ?? { sent: 0, opened: 0, users: 0 },
        byKind: byKind.map((r) => ({ ...r, last_sent_at: toIso(r.last_sent_at) })),
        daily,
        health: health ?? {
          accounts: 0,
          reachable: 0,
          multi_device: 0,
          active_tokens: 0,
          retired_tokens: 0,
          arrival_off: 0,
        },
        total,
        rows: rows.map(({ total: _total, ...row }) => ({
          ...row,
          sent_at: toIso(row.sent_at),
          opened_at: toIso(row.opened_at),
        })),
      };
    }),
  );
}

// ---------------------------------------------------------------------------
// Funnel and retention (#28, item 6)
// ---------------------------------------------------------------------------

export interface FunnelScreenCount {
  screen_id: string;
  users: number;
}

export interface RetentionCohort {
  /** Monday of the sign-up week, YYYY-MM-DD (UTC). */
  week: string;
  /** Sunday of that week. */
  week_end: string;
  size: number;
  d1: number;
  d7: number;
  d30: number;
}

export interface FunnelResult {
  generatedAt: string;
  signedUp: number;
  startedOnboarding: number;
  screens: FunnelScreenCount[];
  finishedOnboarding: number;
  letterReady: number;
  letterKept: number;
  subscribed: number;
  cohorts: RetentionCohort[];
}

/** Last 12 weekly cohorts at most: older weeks add little and cost a lot. */
const RETENTION_WEEKS = 12;

export async function getFunnel(params: { range: FunnelRange }): Promise<FunnelResult> {
  return cachedQuery(`funnel:${params.range}`, () =>
    readOnly(async (query) => {
      const days = FUNNEL_RANGE_DAYS[params.range];
      const since = days === null ? '1970-01-01T00:00:00Z' : hoursAgo(days * 24);
      // Signed-in (not anonymous), not a test account, signed up since $1.
      const cohortCte = `cohort as materialized (
           select u.id as user_id, u.created_at
             from auth.users u
            where u.created_at >= $1::timestamptz
              and not coalesce(u.is_anonymous, false)
              and not ${testAccountSql('u.id')}
         )`;

      const [counts] = await query<{
        signed_up: number;
        started: number;
        finished: number;
        letter_ready: number;
        letter_kept: number;
        subscribed: number;
      }>(
        `with ${cohortCte}
         select count(*)::int as signed_up,
                count(*) filter (where exists (select 1 from public.onboarding_answers oa
                                               where oa.user_id = c.user_id))::int as started,
                count(*) filter (where exists (select 1 from public.profiles p
                                               where p.user_id = c.user_id
                                                 and p.onboarding_completed_at is not null))::int as finished,
                count(*) filter (where exists (select 1 from public.moments m
                                               where m.user_id = c.user_id and m.type = 'letter'
                                                 and m.status = 'ready'))::int as letter_ready,
                count(*) filter (where exists (select 1 from public.moments m
                                               where m.user_id = c.user_id and m.type = 'letter'
                                                 and m.favorited_at is not null))::int as letter_kept,
                count(*) filter (where exists (select 1 from public.subscription_state s
                                               where s.user_id = c.user_id
                                                 and (s.product_id is not null or s.entitlement = 'premium'
                                                      or s.lapsed_at is not null)))::int as subscribed
           from cohort c`,
        [since],
      );

      const screens = await query<FunnelScreenCount>(
        `with ${cohortCte}
         select oa.screen_id, count(distinct oa.user_id)::int as users
           from public.onboarding_answers oa
           join cohort c on c.user_id = oa.user_id
          group by oa.screen_id`,
        [since],
      );

      // Active on day N = any user action (not a system event) on the Nth day
      // after sign-up. Weeks start Monday, UTC.
      const activity = activityUnionSql({ sinceParam: 1, includeSystem: false });
      const cohorts = await query<RetentionCohort>(
        `with ${cohortCte},
         weeks as (
           select c.user_id, c.created_at,
                  date_trunc('week', c.created_at at time zone 'UTC')::date as week
             from cohort c
            where c.created_at >= date_trunc('week', now() at time zone 'UTC') - interval '${RETENTION_WEEKS - 1} weeks'
         ),
         act as materialized (
           select distinct a.user_id,
                  floor(extract(epoch from (a.at - w.created_at)) / 86400)::int as day
             from (${activity}) a
             join weeks w on w.user_id = a.user_id
            where a.action <> 'signed_up'
         )
         select to_char(w.week, 'YYYY-MM-DD') as week,
                to_char(w.week + 6, 'YYYY-MM-DD') as week_end,
                count(*)::int as size,
                count(*) filter (where exists (select 1 from act where act.user_id = w.user_id and act.day = 1))::int as d1,
                count(*) filter (where exists (select 1 from act where act.user_id = w.user_id and act.day = 7))::int as d7,
                count(*) filter (where exists (select 1 from act where act.user_id = w.user_id and act.day = 30))::int as d30
           from weeks w
          group by w.week
          order by w.week desc`,
        [since],
      );

      return {
        generatedAt: new Date().toISOString(),
        signedUp: counts?.signed_up ?? 0,
        startedOnboarding: counts?.started ?? 0,
        screens: [...screens].sort((a, b) => screenRank(a.screen_id) - screenRank(b.screen_id)),
        finishedOnboarding: counts?.finished ?? 0,
        letterReady: counts?.letter_ready ?? 0,
        letterKept: counts?.letter_kept ?? 0,
        subscribed: counts?.subscribed ?? 0,
        cohorts,
      };
    }),
  );
}

// ---------------------------------------------------------------------------
// Quality and safety (#28, item 7) — counts only
// ---------------------------------------------------------------------------

export interface QualityTotals {
  finished: number;
  qa_failed: number;
  retried: number;
  refine_jobs: number;
  refine_users: number;
  ready_moments: number;
  refined_moments: number;
}

export interface QaRuleCount {
  rule: string;
  jobs: number;
}

export interface QaArtifactCount {
  artifact: string;
  finished: number;
  qa_failed: number;
}

export interface CrisisChecks {
  checks: number;
  users: number;
  failed_calls: number;
  last_at: string | null;
}

export interface QualityResult {
  timeZone: string;
  generatedAt: string;
  totals: QualityTotals;
  rules: QaRuleCount[];
  byArtifact: QaArtifactCount[];
  /** Null when `llm_usage` doesn't exist on this database yet. */
  crisis: CrisisChecks | null;
}

export async function getQuality(params: { range: QualityRange }): Promise<QualityResult> {
  return cachedQuery(`quality:${params.range}`, () =>
    readOnly(async (query, { timeZone }) => {
      const since = hoursAgo(QUALITY_RANGE_DAYS[params.range] * 24);

      const [totals] = await query<QualityTotals>(
        `select count(*) filter (where j.finished_at is not null)::int as finished,
                count(*) filter (where j.status = 'qa_failed')::int as qa_failed,
                count(*) filter (where j.finished_at is not null and j.attempt > 1)::int as retried,
                count(*) filter (where j.artifact = 'refine')::int as refine_jobs,
                count(distinct j.user_id) filter (where j.artifact = 'refine')::int as refine_users,
                (select count(*)::int from public.moments m
                  where m.status = 'ready' and m.created_at >= $1::timestamptz) as ready_moments,
                (select count(*)::int from public.moments m
                  where m.status = 'ready' and m.refine_of is not null
                    and m.created_at >= $1::timestamptz) as refined_moments
           from public.generation_jobs j
          where j.created_at >= $1::timestamptz`,
        [since],
      );

      const rules = await query<QaRuleCount>(
        `select trim(r.rule) as rule, count(*)::int as jobs
           from public.generation_jobs j
          cross join lateral unnest(string_to_array(substr(j.error, 4), ',')) as r(rule)
          where j.created_at >= $1::timestamptz and j.error like 'qa:%' and trim(r.rule) <> ''
          group by 1
          order by count(*) desc, 1`,
        [since],
      );

      const byArtifact = await query<QaArtifactCount>(
        `select j.artifact::text as artifact,
                count(*) filter (where j.finished_at is not null)::int as finished,
                count(*) filter (where j.status = 'qa_failed')::int as qa_failed
           from public.generation_jobs j
          where j.created_at >= $1::timestamptz
          group by j.artifact
          order by count(*) filter (where j.status = 'qa_failed') desc, count(*) desc, j.artifact`,
        [since],
      );

      let crisis: CrisisChecks | null = null;
      if (await tableExists(query, 'public.llm_usage')) {
        const [row] = await query<CrisisChecks>(
          `select count(*)::int as checks, count(distinct lu.user_id)::int as users,
                  count(*) filter (where lu.status = 'error')::int as failed_calls,
                  max(lu.created_at) as last_at
             from public.llm_usage lu
            where lu.artifact = 'crisis_check' and lu.created_at >= $1::timestamptz`,
          [since],
        );
        crisis = row
          ? { ...row, last_at: toIso(row.last_at) }
          : { checks: 0, users: 0, failed_calls: 0, last_at: null };
      }

      return {
        timeZone,
        generatedAt: new Date().toISOString(),
        totals: totals ?? {
          finished: 0,
          qa_failed: 0,
          retried: 0,
          refine_jobs: 0,
          refine_users: 0,
          ready_moments: 0,
          refined_moments: 0,
        },
        rules,
        byArtifact,
        crisis,
      };
    }),
  );
}

// ---------------------------------------------------------------------------
// User Struggles: obstacles, mood and main goal from onboarding answers
// ---------------------------------------------------------------------------

export interface StrugglesResult {
  generatedAt: string;
  /** People in range who answered at least one of the three questions. */
  respondents: number;
  /** People who answered each question. */
  answered: Record<StruggleQuestion, number>;
  counts: AnswerCount[];
  matrix: MatrixCell[];
  weeks: WeekCount[];
}

export async function getStruggles(params: { range: StruggleRange }): Promise<StrugglesResult> {
  return cachedQuery(`struggles:${params.range}`, () =>
    readOnly(async (query) => {
      const days = STRUGGLE_RANGE_DAYS[params.range];
      const since = days === null ? '1970-01-01T00:00:00Z' : hoursAgo(days * 24);
      // Signed-in, not a test account, signed up since $1; their latest answer
      // per screen; one row per (person, question, value). Labels only, no free text.
      const answersCte = `cohort as materialized (
           select u.id as user_id, u.created_at
             from auth.users u
            where u.created_at >= $1::timestamptz
              and not coalesce(u.is_anonymous, false)
              and not ${testAccountSql('u.id')}
         ),
         latest as materialized (
           select distinct on (oa.user_id, oa.screen_id) oa.user_id, oa.screen_id, oa.answer
             from public.onboarding_answers oa
             join cohort c on c.user_id = oa.user_id
            where oa.screen_id in ('a04-goals', 'q-priority', 'a05-feeling', 'a06-obstacle')
              and not coalesce(oa.skipped, false)
            order by oa.user_id, oa.screen_id, oa.created_at desc
         ),
         ans as materialized (
           select s.user_id, s.question, s.value
             from (
               select l.user_id, 'obstacle' as question, v.value
                 from latest l
                cross join lateral jsonb_array_elements_text(
                  case jsonb_typeof(l.answer) when 'array' then l.answer
                       when 'string' then jsonb_build_array(l.answer) else '[]'::jsonb end) as v(value)
                where l.screen_id = 'a06-obstacle'
               union all
               select l.user_id, 'feeling', l.answer #>> '{}'
                 from latest l
                where l.screen_id = 'a05-feeling' and jsonb_typeof(l.answer) = 'string'
               union all
               select g.user_id, 'goal',
                      coalesce(case jsonb_typeof(p.answer) when 'string' then p.answer #>> '{}' end,
                               case jsonb_typeof(g.answer) when 'array' then g.answer ->> 0
                                    when 'string' then g.answer #>> '{}' end)
                 from latest g
                 left join latest p on p.user_id = g.user_id and p.screen_id = 'q-priority'
                where g.screen_id = 'a04-goals'
             ) s
            where nullif(trim(s.value), '') is not null
         )`;

      const counts = await query<AnswerCount>(
        `with ${answersCte}
         select a.question, a.value, count(distinct a.user_id)::int as users
           from ans a
          group by a.question, a.value`,
        [since],
      );

      const totals = await query<{ question: StruggleQuestion | 'any'; users: number }>(
        `with ${answersCte}
         select a.question, count(distinct a.user_id)::int as users from ans a group by a.question
         union all
         select 'any', count(distinct a.user_id)::int from ans a`,
        [since],
      );

      const matrix = await query<MatrixCell>(
        `with ${answersCte}
         select o.value as obstacle, g.value as goal, count(distinct o.user_id)::int as users
           from ans o
           join ans g on g.user_id = o.user_id and g.question = 'goal'
          where o.question = 'obstacle'
          group by o.value, g.value`,
        [since],
      );

      // Mood by sign-up week (Monday, UTC), for the trend chart.
      const weeks = await query<WeekCount>(
        `with ${answersCte}
         select to_char(date_trunc('week', c.created_at at time zone 'UTC')::date, 'YYYY-MM-DD') as week,
                count(*)::int as answered,
                count(*) filter (where a.value = any($2::text[]))::int as low
           from ans a
           join cohort c on c.user_id = a.user_id
          where a.question = 'feeling'
            and c.created_at >= date_trunc('week', now() at time zone 'UTC') - interval '${TREND_WEEKS - 1} weeks'
          group by 1
          order by 1`,
        [since, [...LOW_FEELINGS]],
      );

      const total = (q: StruggleQuestion | 'any') =>
        totals.find((t) => t.question === q)?.users ?? 0;
      return {
        generatedAt: new Date().toISOString(),
        respondents: total('any'),
        answered: { obstacle: total('obstacle'), feeling: total('feeling'), goal: total('goal') },
        counts,
        matrix,
        weeks,
      };
    }),
  );
}

// ---------------------------------------------------------------------------
// Voice & storage cost (#28, item 8)
// ---------------------------------------------------------------------------

export interface VoiceTotals {
  calls: number;
  failed: number;
  characters: number;
  audio_ms: number;
  /** Sum of priced calls; unpriced calls are counted separately. */
  cost_usd: number;
  unpriced_calls: number;
  users: number;
}

export interface VoiceBreakdownRow {
  key: string;
  calls: number;
  characters: number;
  /** ElevenLabs credits billed (its billing unit); 0 where none were reported. */
  credits: number;
  cost_usd: number;
  unpriced_calls: number;
  failed: number;
}

export interface VoiceDay {
  day: string;
  characters: number;
  cost_usd: number;
}

export interface StorageTotals {
  files: number;
  bytes: number;
  added_files: number;
  added_bytes: number;
  users: number;
}

export interface StorageUserRow {
  user_id: string;
  email: string | null;
  name: string | null;
  files: number;
  bytes: number;
}

export interface CostsResult {
  timeZone: string;
  generatedAt: string;
  /** Null when `voice_usage` isn't on this database yet. */
  voice: {
    totals: VoiceTotals;
    byArtifact: VoiceBreakdownRow[];
    byProvider: VoiceBreakdownRow[];
    /** Which voice spoke: catalog key, `own`, or none recorded. */
    byVoice: VoiceBreakdownRow[];
    daily: VoiceDay[];
  } | null;
  /** Null when this role can't read storage. */
  storage: { totals: StorageTotals; topUsers: StorageUserRow[] } | null;
}

/** `audio/{user_id}/{moment_id}.mp3`; sizes are in the object metadata. */
const AUDIO_OBJECTS_SQL = `storage.objects o where o.bucket_id = 'audio'`;
const OBJECT_SIZE_SQL = `coalesce((o.metadata ->> 'size')::bigint, 0)`;

export async function getCosts(params: { range: CostRange }): Promise<CostsResult> {
  return cachedQuery(`costs:${params.range}`, () =>
    readOnly(async (query, { timeZone }) => {
      const since = hoursAgo(COST_RANGE_DAYS[params.range] * 24);

      let voice: CostsResult['voice'] = null;
      if (await tableExists(query, 'public.voice_usage')) {
        const breakdown = (column: string) => `
          select ${column} as key, count(*)::int as calls,
                 coalesce(sum(v.characters), 0)::int as characters,
                 coalesce(sum(v.credits), 0)::int as credits,
                 coalesce(sum(v.cost_usd), 0)::float as cost_usd,
                 count(*) filter (where v.status = 'ok' and v.cost_usd is null)::int as unpriced_calls,
                 count(*) filter (where v.status = 'error')::int as failed
            from public.voice_usage v
           where v.created_at >= $1::timestamptz
           group by 1
           order by count(*) desc, 1`;
        const [totals] = await query<VoiceTotals>(
          `select count(*)::int as calls,
                  count(*) filter (where v.status = 'error')::int as failed,
                  coalesce(sum(v.characters), 0)::int as characters,
                  coalesce(sum(v.audio_ms), 0)::bigint::float as audio_ms,
                  coalesce(sum(v.cost_usd), 0)::float as cost_usd,
                  count(*) filter (where v.status = 'ok' and v.cost_usd is null)::int as unpriced_calls,
                  count(distinct v.user_id)::int as users
             from public.voice_usage v
            where v.created_at >= $1::timestamptz`,
          [since],
        );
        const byArtifact = await query<VoiceBreakdownRow>(breakdown('v.artifact'), [since]);
        const byProvider = await query<VoiceBreakdownRow>(breakdown('v.provider'), [since]);
        const byVoice = await query<VoiceBreakdownRow>(
          breakdown("coalesce(v.voice_key, 'unknown')"),
          [since],
        );
        const daily = await query<VoiceDay>(
          `select to_char((v.created_at at time zone 'UTC')::date, 'YYYY-MM-DD') as day,
                  coalesce(sum(v.characters), 0)::int as characters,
                  coalesce(sum(v.cost_usd), 0)::float as cost_usd
             from public.voice_usage v
            where v.created_at >= $1::timestamptz
            group by 1
            order by 1`,
          [since],
        );
        voice = {
          totals: totals ?? {
            calls: 0,
            failed: 0,
            characters: 0,
            audio_ms: 0,
            cost_usd: 0,
            unpriced_calls: 0,
            users: 0,
          },
          byArtifact,
          byProvider,
          byVoice,
          daily,
        };
      }

      const [access] = await query<{ storage: boolean }>(
        `select coalesce(to_regclass('storage.objects') is not null
                  and has_table_privilege('storage.objects', 'select'), false) as storage`,
      );
      let storage: CostsResult['storage'] = null;
      if (access?.storage) {
        const [totals] = await query<StorageTotals>(
          `select count(*)::int as files, coalesce(sum(${OBJECT_SIZE_SQL}), 0)::bigint::float as bytes,
                  count(*) filter (where o.created_at >= $1::timestamptz)::int as added_files,
                  coalesce(sum(${OBJECT_SIZE_SQL}) filter (where o.created_at >= $1::timestamptz), 0)::bigint::float as added_bytes,
                  count(distinct split_part(o.name, '/', 1))::int as users
             from ${AUDIO_OBJECTS_SQL}`,
          [since],
        );
        const topUsers = await query<StorageUserRow>(
          `with per_user as (
             select split_part(o.name, '/', 1) as owner, count(*)::int as files,
                    sum(${OBJECT_SIZE_SQL})::bigint::float as bytes
               from ${AUDIO_OBJECTS_SQL}
              group by 1
           )
           select pu.owner as user_id, u.email::text as email, p.name, pu.files, pu.bytes
             from per_user pu
             left join auth.users u on u.id::text = pu.owner
             left join public.profiles p on p.user_id::text = pu.owner
            order by pu.bytes desc, pu.owner
            limit 10`,
        );
        storage = {
          totals: totals ?? { files: 0, bytes: 0, added_files: 0, added_bytes: 0, users: 0 },
          topUsers,
        };
      }

      return { timeZone, generatedAt: new Date().toISOString(), voice, storage };
    }),
  );
}

// ---------------------------------------------------------------------------
// Kill switches (#28, item 9)
// ---------------------------------------------------------------------------

export interface AppSwitchChange {
  id: number;
  changedBy: string | null;
  changedAt: string;
  changes: string[];
}

export interface AppSwitchesResult {
  row: AppSwitchesRow;
  changes: AppSwitchChange[];
  timeZone: string;
  generatedAt: string;
}

/** The switches and the last 10 changes, or null before the migration has run. */
export async function getAppSwitches(options?: {
  fresh?: boolean;
}): Promise<AppSwitchesResult | null> {
  return cachedQuery(
    'app-switches',
    () =>
      readOnly(async (query, { timeZone }) => {
        if (!(await tableExists(query, 'public.app_switches'))) return null;
        const [row] = await query<{
          maintenance_enabled: boolean;
          maintenance_message: string | null;
          ambient_music_enabled: boolean;
          generation_paused: boolean;
          generation_paused_message: string | null;
          own_voice_enabled: boolean;
          own_voice_available: boolean;
          razorpay_ucb: boolean;
          razorpay_ucb_available: boolean;
          updated_by: string | null;
          updated_at: string;
          revision: string;
        }>(
          // own_voice_enabled and razorpay_ucb through to_jsonb: a database before the backend's
          // 20261201010000 migration has no such column, and the page must still load.
          `select maintenance_enabled, maintenance_message, ambient_music_enabled,
                  generation_paused, generation_paused_message,
                  coalesce((to_jsonb(s) ->> 'own_voice_enabled')::boolean, true) as own_voice_enabled,
                  to_jsonb(s) ? 'own_voice_enabled' as own_voice_available,
                  coalesce((to_jsonb(s) ->> 'razorpay_ucb')::boolean, false) as razorpay_ucb,
                  to_jsonb(s) ? 'razorpay_ucb' as razorpay_ucb_available,
                  updated_by, updated_at, updated_at::text as revision
             from public.app_switches s where id = 1`,
        );
        if (!row) return null;
        const log = (await tableExists(query, 'public.app_switch_log'))
          ? await query<{
              id: number;
              changed_by: string | null;
              changed_at: string;
              old_values: Record<string, unknown>;
              new_values: Record<string, unknown>;
            }>(
              `select id, changed_by, changed_at, old_values, new_values
                 from public.app_switch_log order by changed_at desc, id desc limit 10`,
            )
          : [];
        return {
          row: {
            maintenanceEnabled: row.maintenance_enabled,
            maintenanceMessage: row.maintenance_message,
            ambientMusicEnabled: row.ambient_music_enabled,
            generationPaused: row.generation_paused,
            generationPausedMessage: row.generation_paused_message,
            ownVoiceEnabled: row.own_voice_enabled,
            ownVoiceAvailable: row.own_voice_available,
            razorpayUcbEnabled: row.razorpay_ucb,
            razorpayUcbAvailable: row.razorpay_ucb_available,
            updatedBy: row.updated_by,
            updatedAt: toIso(row.updated_at),
            revision: row.revision,
          },
          changes: log.map((entry) => ({
            id: Number(entry.id),
            changedBy: entry.changed_by,
            changedAt: toIso(entry.changed_at),
            changes: describeChange(entry.old_values, entry.new_values),
          })),
          timeZone,
          generatedAt: new Date().toISOString(),
        };
      }),
    options?.fresh ? { fresh: true } : undefined,
  );
}

// ---------------------------------------------------------------------------
// Store rating: the rating ask per arm of the review-prompt-timing A/B test
// ---------------------------------------------------------------------------

export interface RatingArmRow {
  variant: string;
  /** People with at least one counted moment (finished, or left after 15+ s). */
  counted_people: number;
  counted_moments: number;
  counted_left: number;
  /** OS rating sheets requested. */
  prompts: number;
  prompted_people: number;
  prompts_after_leaving: number;
  /** Average counted-moment number at the ask (1 for `first`, 2+ for `control`). */
  avg_moment_at_ask: number | null;
  /** "Rate Aura" taps in Settings. */
  store_opened: number;
}

export interface RatingPlatformRow {
  variant: string;
  platform: string;
  counted_people: number;
  prompts: number;
}

export interface RatingDayRow {
  day: string;
  variant: string;
  counted_moments: number;
  prompts: number;
}

export interface RatingResult {
  generatedAt: string;
  /** False until migration 20261202010000_review_prompt_events has run. */
  available: boolean;
  arms: RatingArmRow[];
  platforms: RatingPlatformRow[];
  days: RatingDayRow[];
  lastEventAt: string | null;
}

export async function getStoreRating(params: { range: RatingRange }): Promise<RatingResult> {
  return cachedQuery(`ratings:${params.range}`, () =>
    readOnly(async (query, { timeZone }) => {
      const generatedAt = new Date().toISOString();
      if (!(await tableExists(query, 'public.review_prompt_events'))) {
        return {
          generatedAt,
          available: false,
          arms: [],
          platforms: [],
          days: [],
          lastEventAt: null,
        };
      }
      const since = hoursAgo(RATING_RANGE_DAYS[params.range] * 24);

      const arms = await query<RatingArmRow>(
        `select e.variant,
                count(distinct e.user_id) filter (where e.event = 'moment_counted')::int as counted_people,
                count(*) filter (where e.event = 'moment_counted')::int as counted_moments,
                count(*) filter (where e.event = 'moment_counted' and e.trigger = 'left')::int as counted_left,
                count(*) filter (where e.event = 'prompt_requested')::int as prompts,
                count(distinct e.user_id) filter (where e.event = 'prompt_requested')::int as prompted_people,
                count(*) filter (where e.event = 'prompt_requested' and e.trigger = 'left')::int as prompts_after_leaving,
                round(avg(e.moment_number) filter (where e.event = 'prompt_requested'), 2)::float8 as avg_moment_at_ask,
                count(*) filter (where e.event = 'store_opened')::int as store_opened
           from public.review_prompt_events e
          where e.created_at >= $1::timestamptz
          group by e.variant
          order by e.variant`,
        [since],
      );

      const platforms = await query<RatingPlatformRow>(
        `select e.variant, e.platform,
                count(distinct e.user_id) filter (where e.event = 'moment_counted')::int as counted_people,
                count(*) filter (where e.event = 'prompt_requested')::int as prompts
           from public.review_prompt_events e
          where e.created_at >= $1::timestamptz
          group by e.variant, e.platform
          order by e.variant, e.platform`,
        [since],
      );

      const days = await query<RatingDayRow>(
        `select to_char((e.created_at at time zone $2::text)::date, 'YYYY-MM-DD') as day,
                e.variant,
                count(*) filter (where e.event = 'moment_counted')::int as counted_moments,
                count(*) filter (where e.event = 'prompt_requested')::int as prompts
           from public.review_prompt_events e
          where e.created_at >= $1::timestamptz
          group by 1, 2
          order by 1 desc, 2`,
        [since, timeZone],
      );

      const [last] = await query<{ last_at: string | null }>(
        `select max(e.created_at) as last_at from public.review_prompt_events e`,
      );

      return {
        generatedAt,
        available: true,
        arms,
        platforms,
        days,
        lastEventAt: toIso(last?.last_at ?? null),
      };
    }),
  );
}

// ---------------------------------------------------------------------------
// Profit (2026-12-02): revenue against AI cost, by week / month / quarter / year
// ---------------------------------------------------------------------------

export interface ProfitArtifactRow {
  artifact: string;
  /** Finished generations of this kind in the window. */
  made: number;
  llmCost: number;
  voiceCost: number;
}

export interface ProfitUserRow {
  user_id: string;
  email: string | null;
  name: string | null;
  plan: PlanStatus;
  llmCost: number;
  voiceCost: number;
  moments: number;
}

export interface ProfitResult {
  period: Period;
  generatedAt: string;
  /** Oldest period start shown (the window), YYYY-MM-DD. */
  since: string;
  rows: ProfitRow[];
  byArtifact: ProfitArtifactRow[];
  topUsers: ProfitUserRow[];
  /** AI cost per user (30 days; first 3 / 7 days after signup), for offer suggestions. */
  costStats: UserCostStats;
  /** What's missing, so the page can say why a number is empty. */
  sources: { revenue: boolean; revenueRows: number; llm: boolean; voice: boolean };
}

const PERIOD_STEP: Record<Period, string> = {
  week: '1 week',
  month: '1 month',
  quarter: '3 months',
  year: '1 year',
};

export async function getProfit(params: { period: Period }): Promise<ProfitResult> {
  return cachedQuery(`profit:${params.period}`, () =>
    readOnly(async (query) => {
      const p = params.period;
      const count = PERIOD_COUNT[p];
      const step = PERIOD_STEP[p];
      // Period starts, oldest first, UTC.
      const starts = await query<{ start: string }>(
        `select to_char(g::date, 'YYYY-MM-DD') as start
           from generate_series(
             date_trunc('${p}', (now() at time zone 'UTC')) - ($1::int * interval '${step}'),
             date_trunc('${p}', (now() at time zone 'UTC')),
             interval '${step}') g
          order by g`,
        [count - 1],
      );
      const since = starts[0]?.start ?? new Date().toISOString().slice(0, 10);
      const bucket = (col: string) =>
        `to_char(date_trunc('${p}', (${col} at time zone 'UTC'))::date, 'YYYY-MM-DD')`;

      const [hasRevenue, hasLlm, hasVoice] = await Promise.all([
        tableExists(query, 'public.revenuecat_metrics_daily'),
        tableExists(query, 'public.llm_usage'),
        tableExists(query, 'public.voice_usage'),
      ]);

      type Bucketed = Record<string, Record<string, number | null>>;
      const into = (rows: Record<string, unknown>[]): Bucketed =>
        Object.fromEntries(
          rows.map((r) => [
            String(r.start),
            Object.fromEntries(
              Object.entries(r)
                .filter(([k]) => k !== 'start')
                .map(([k, v]) => [k, v === null ? null : num(v)]),
            ),
          ]),
        );

      let revenueRows = 0;
      let revenue: Bucketed = {};
      if (hasRevenue) {
        const rows = await query<Record<string, unknown>>(
          `select to_char(date_trunc('${p}', r.date::timestamp)::date, 'YYYY-MM-DD') as start,
                  coalesce(sum(r.revenue_usd), 0)::float8 as revenue,
                  coalesce(sum(r.new_trials), 0)::int as new_trials,
                  coalesce(sum(r.new_paid), 0)::int as new_paid,
                  (array_agg(r.active_subscriptions order by r.date desc))[1] as paying,
                  count(*)::int as days
             from public.revenuecat_metrics_daily r
            where r.date >= $1::date
            group by 1`,
          [since],
        );
        revenueRows = rows.reduce((t, r) => t + num(r.days), 0);
        revenue = into(rows);
      }
      const llm: Bucketed = hasLlm
        ? into(
            await query(
              `select ${bucket('u.created_at')} as start, coalesce(sum(u.cost_usd), 0)::float8 as cost
                 from public.llm_usage u where u.created_at >= $1::date group by 1`,
              [since],
            ),
          )
        : {};
      const voice: Bucketed = hasVoice
        ? into(
            await query(
              `select ${bucket('v.created_at')} as start, coalesce(sum(v.cost_usd), 0)::float8 as cost
                 from public.voice_usage v where v.created_at >= $1::date group by 1`,
              [since],
            ),
          )
        : {};
      const usage = into(
        await query(
          `select ${bucket('j.created_at')} as start,
                  count(*) filter (where j.status = 'succeeded' and j.artifact::text not like 'affirmation%')::int as moments,
                  count(distinct j.user_id)::int as active_users
             from public.generation_jobs j where j.created_at >= $1::date group by 1`,
          [since],
        ),
      );
      const signups = into(
        await query(
          `select ${bucket('u.created_at')} as start, count(*)::int as signups
             from auth.users u where u.created_at >= $1::date group by 1`,
          [since],
        ),
      );

      const rows: ProfitRow[] = starts.map(({ start }) => ({
        start,
        revenue: revenue[start]?.revenue ?? 0,
        newTrials: revenue[start]?.new_trials ?? 0,
        newPaid: revenue[start]?.new_paid ?? 0,
        paying: revenue[start]?.paying ?? null,
        llmCost: llm[start]?.cost ?? 0,
        voiceCost: voice[start]?.cost ?? 0,
        moments: usage[start]?.moments ?? 0,
        activeUsers: usage[start]?.active_users ?? 0,
        signups: signups[start]?.signups ?? 0,
      }));

      const byArtifact = await query<Record<string, unknown>>(
        `with made as (
           select artifact::text as artifact, count(*)::int as made from public.generation_jobs
            where status = 'succeeded' and created_at >= $1::date group by 1
         ),
         llm as (${hasLlm ? `select artifact::text as artifact, sum(cost_usd)::float8 as cost from public.llm_usage where created_at >= $1::date group by 1` : `select null::text as artifact, 0::float8 as cost where false`}),
         voice as (${hasVoice ? `select artifact::text as artifact, sum(cost_usd)::float8 as cost from public.voice_usage where created_at >= $1::date group by 1` : `select null::text as artifact, 0::float8 as cost where false`})
         select k.artifact, coalesce(m.made, 0) as made,
                coalesce(l.cost, 0) as llm_cost, coalesce(v.cost, 0) as voice_cost
           from (select artifact from made union select artifact from llm union select artifact from voice) k
           left join made m using (artifact)
           left join llm l using (artifact)
           left join voice v using (artifact)
          order by coalesce(l.cost, 0) + coalesce(v.cost, 0) desc`,
        [since],
      );

      const topUsers = await query<Record<string, unknown>>(
        `with spend as (
           ${hasLlm ? `select user_id, cost_usd::float8 as llm, 0::float8 as voice from public.llm_usage where created_at >= $1::date and user_id is not null` : `select null::uuid as user_id, 0::float8 as llm, 0::float8 as voice where false`}
           union all
           ${hasVoice ? `select user_id, 0::float8, cost_usd::float8 from public.voice_usage where created_at >= $1::date and user_id is not null` : `select null::uuid, 0::float8, 0::float8 where false`}
         ),
         per_user as (
           select user_id, coalesce(sum(llm), 0) as llm, coalesce(sum(voice), 0) as voice
             from spend group by 1
         )
         select pu.user_id::text as user_id, u.email::text as email, p.name, ${PLAN_SQL} as plan,
                pu.llm, pu.voice,
                (select count(*) from public.generation_jobs j
                  where j.user_id = pu.user_id and j.status = 'succeeded'
                    and j.artifact::text not like 'affirmation%' and j.created_at >= $1::date)::int as moments
           from per_user pu
           left join auth.users u on u.id = pu.user_id
           left join public.profiles p on p.user_id = pu.user_id
           left join public.subscription_state s on s.user_id = pu.user_id
          order by pu.llm + pu.voice desc
          limit 15`,
        [since],
      );

      // Per-user AI cost, for offer pricing. Only users who cost anything count:
      // everyone who onboards gets a letter, so a zero means not really a user.
      const spendSql = `${hasLlm ? `select user_id, created_at, cost_usd::float8 as cost from public.llm_usage where user_id is not null and cost_usd is not null` : `select null::uuid as user_id, null::timestamptz as created_at, 0::float8 as cost where false`}
           union all
           ${hasVoice ? `select user_id, created_at, cost_usd::float8 from public.voice_usage where user_id is not null and cost_usd is not null` : `select null::uuid, null::timestamptz, 0::float8 where false`}`;
      const [stats] = await query<Record<string, unknown>>(
        `with spend as (${spendSql}),
         last30 as (
           select user_id, sum(cost) as c from spend
            where created_at >= now() - interval '30 days' group by 1 having sum(cost) > 0
         ),
         firsts as (
           select s.user_id,
                  sum(s.cost) filter (where s.created_at < u.created_at + interval '3 days') as d3,
                  sum(s.cost) filter (where s.created_at < u.created_at + interval '7 days') as d7,
                  bool_and(u.created_at <= now() - interval '3 days') as full3,
                  bool_and(u.created_at <= now() - interval '7 days') as full7
             from spend s join auth.users u on u.id = s.user_id
            group by 1
         )
         select (select count(*) from last30)::int as users,
                (select avg(c) from last30)::float8 as avg,
                (select percentile_cont(0.5) within group (order by c) from last30)::float8 as p50,
                (select percentile_cont(0.9) within group (order by c) from last30)::float8 as p90,
                (select max(c) from last30)::float8 as max,
                (select avg(d3) from firsts where full3 and d3 > 0)::float8 as first3_avg,
                (select percentile_cont(0.9) within group (order by d3) from firsts where full3 and d3 > 0)::float8 as first3_p90,
                (select avg(d7) from firsts where full7 and d7 > 0)::float8 as first7_avg,
                (select percentile_cont(0.9) within group (order by d7) from firsts where full7 and d7 > 0)::float8 as first7_p90`,
      );
      const costStats: UserCostStats = {
        users: num(stats?.users),
        avg: num(stats?.avg),
        p50: num(stats?.p50),
        p90: num(stats?.p90),
        max: num(stats?.max),
        first3Avg: num(stats?.first3_avg),
        first3P90: num(stats?.first3_p90),
        first7Avg: num(stats?.first7_avg),
        first7P90: num(stats?.first7_p90),
      };

      return {
        period: p,
        generatedAt: new Date().toISOString(),
        since,
        costStats,
        rows,
        byArtifact: byArtifact.map((r) => ({
          artifact: String(r.artifact),
          made: num(r.made),
          llmCost: num(r.llm_cost),
          voiceCost: num(r.voice_cost),
        })),
        topUsers: topUsers.map((r) => ({
          user_id: String(r.user_id),
          email: (r.email as string | null) ?? null,
          name: (r.name as string | null) ?? null,
          plan: r.plan as PlanStatus,
          llmCost: num(r.llm),
          voiceCost: num(r.voice),
          moments: num(r.moments),
        })),
        sources: { revenue: hasRevenue, revenueRows, llm: hasLlm, voice: hasVoice },
      };
    }),
  );
}

// ---------------------------------------------------------------------------
// Moment feedback (2026-12-17, S6): notes sent from the player about a moment
// ---------------------------------------------------------------------------

export interface FeedbackRow {
  id: string;
  user_id: string;
  note: string;
  /** The note matched the crisis keyword list; she was shown support resources. */
  crisis_flagged: boolean;
  created_at: string;
  /** The account behind the note; null once it is gone. */
  email: string | null;
  name: string | null;
  moment_id: string;
  moment_title: string | null;
  moment_type: string | null;
  moment_goal: string | null;
  moment_body: string | null;
  moment_created_at: string | null;
}

export interface FeedbackResult {
  timeZone: string;
  generatedAt: string;
  /** False until migration 20261217120000_moment_feedback has run. */
  available: boolean;
  /** Notes in the range (the list shows at most `limit`, newest first). */
  total: number;
  crisis: number;
  limit: number;
  rows: FeedbackRow[];
}

export async function getMomentFeedback(params: { range: FeedbackRange }): Promise<FeedbackResult> {
  return cachedQuery(`feedback:${params.range}`, () =>
    readOnly(async (query, { timeZone }) => {
      const generatedAt = new Date().toISOString();
      if (!(await tableExists(query, 'public.moment_feedback'))) {
        return {
          timeZone,
          generatedAt,
          available: false,
          total: 0,
          crisis: 0,
          limit: FEEDBACK_LIMIT,
          rows: [],
        };
      }
      const since = hoursAgo(FEEDBACK_RANGE_DAYS[params.range] * 24);

      const [counts] = await query<{ total: number; crisis: number }>(
        `select count(*)::int as total, count(*) filter (where f.crisis_flagged)::int as crisis
           from public.moment_feedback f
          where f.created_at >= $1::timestamptz`,
        [since],
      );

      const rows = await query<FeedbackRow>(
        `select f.id, f.user_id, f.note, f.crisis_flagged, f.created_at,
                u.email::text as email, p.name,
                f.moment_id, m.title as moment_title, m.type::text as moment_type,
                m.goal_key as moment_goal, m.body as moment_body,
                m.created_at as moment_created_at
           from public.moment_feedback f
           left join public.moments m on m.id = f.moment_id
           left join auth.users u on u.id = f.user_id
           left join public.profiles p on p.user_id = f.user_id
          where f.created_at >= $1::timestamptz
          order by f.created_at desc, f.id desc
          limit $2`,
        [since, FEEDBACK_LIMIT],
      );

      return {
        timeZone,
        generatedAt,
        available: true,
        total: counts?.total ?? 0,
        crisis: counts?.crisis ?? 0,
        limit: FEEDBACK_LIMIT,
        rows,
      };
    }),
  );
}

// ---------------------------------------------------------------------------
// Failed Razorpay webhooks (read-only list)
// ---------------------------------------------------------------------------

export interface RazorpayWebhookFailureRow {
  id: string;
  event: string;
  subject: string | null;
  body: unknown;
  status: 'pending' | 'done' | 'failed';
  attempts: number;
  last_error: string | null;
  next_attempt_at: string;
  resolved_at: string | null;
  created_at: string;
}

export interface RazorpayFailuresResult {
  generatedAt: string;
  timeZone: string;
  /** False until migration 20261221130000_razorpay_retries has run. */
  available: boolean;
  rows: RazorpayWebhookFailureRow[];
}

export async function getRazorpayFailures(): Promise<RazorpayFailuresResult> {
  return cachedQuery('razorpay-failures', () =>
    readOnly(async (query, { timeZone }) => {
      const generatedAt = new Date().toISOString();
      if (!(await tableExists(query, 'public.razorpay_webhook_failures'))) {
        return { generatedAt, timeZone, available: false, rows: [] };
      }
      const rows = await query<RazorpayWebhookFailureRow>(
        `select id, event, subject, body, status, attempts, last_error,
                next_attempt_at, resolved_at, created_at
           from public.razorpay_webhook_failures
          order by created_at desc, id desc
          limit 200`,
      );
      return { generatedAt, timeZone, available: true, rows };
    }),
  );
}

// ---------------------------------------------------------------------------
// Push messages written in the admin panel
// ---------------------------------------------------------------------------

export interface AdminMessageRow {
  id: string;
  actor: string;
  audience: MessageAudience;
  title: string;
  body: string;
  push: boolean;
  popup: boolean;
  /** The longer popup text, when it has one. */
  popupBody: string | null;
  selected: number;
  sent: number;
  failed: number;
  unreachable: number;
  waiting: number;
  /** Tapped the push, saw it in the app, and either of the two. */
  opened: number;
  seen: number;
  read: number;
  createdAt: string;
}

export interface AdminMessages {
  rows: AdminMessageRow[];
  timeZone: string;
  generatedAt: string;
}

/** The newest messages with their results. Null until the backend's migration has run. */
export async function getAdminMessages(): Promise<AdminMessages | null> {
  return cachedQuery('messages', () =>
    readOnly(async (query, { timeZone }) => {
      if (!(await tableExists(query, 'public.admin_messages'))) return null;
      const rows = await query<AdminMessageRow>(
        `select m.id, m.actor, m.audience, m.title, m.body, m.push, m.popup,
                m.popup_body as "popupBody", m.selected_count as selected,
                r.sent, r.failed, r.unreachable, r.waiting, r.opened, r.seen, r.read,
                m.created_at as "createdAt"
           from (select * from public.admin_messages order by created_at desc, id limit 30) m
          cross join lateral (
            select count(*) filter (where status = 'sent')::int as sent,
                   count(*) filter (where status = 'failed')::int as failed,
                   count(*) filter (where status = 'unreachable')::int as unreachable,
                   count(*) filter (where status in ('pending', 'sending'))::int as waiting,
                   count(opened_at)::int as opened,
                   count(seen_at)::int as seen,
                   count(coalesce(opened_at, seen_at))::int as read
              from public.admin_message_recipients where message_id = m.id
          ) r
          order by m.created_at desc, m.id`,
      );
      return {
        rows: rows.map((row) => ({ ...row, createdAt: toIso(row.createdAt) })),
        timeZone,
        generatedAt: new Date().toISOString(),
      };
    }),
  );
}

export interface TestAccount {
  id: string;
  label: string;
  /** False: only a popup can reach it. */
  pushable: boolean;
}

/** Team accounts for the test send. */
export async function getTestAccounts(): Promise<TestAccount[]> {
  return readOnly((query) =>
    query<TestAccount>(
      `select u.id, coalesce(nullif(btrim(p.name), ''), 'No name') || ' · '
              || coalesce(u.email::text, left(u.id::text, 8)) as label,
              exists (select 1 from public.notification_tokens t
                       where t.user_id = u.id and t.active) as pushable
         from public.internal_accounts ia
         join auth.users u on u.id = ia.user_id
         left join public.profiles p on p.user_id = u.id
        order by pushable desc, label
        limit 200`,
    ),
  );
}
