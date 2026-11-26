import 'server-only';

import { activityUnionSql } from './activity';
import type { AppConfigRow, Platform } from './app-config';
import { readOnly, readOnlyWeb } from './db';
import {
  isUuid,
  likePattern,
  PAGE_SIZE,
  WINDOW_HOURS,
  type FeedParams,
  type SupportParams,
  type UserListParams,
} from './params';
import { PLAN_SQL, type PlanStatus } from './plan';

/**
 * Every query the dashboard reads with. All read-only (see db.ts — the one
 * write, to app_config, lives there too); every value
 * travels as a bind parameter — the only things interpolated into SQL are
 * fixed fragments from this file and activity.ts.
 */

const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();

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
}

const USER_ACTIVITY_SINCE_1 = activityUnionSql({ sinceParam: 1, includeSystem: false });

export async function getOverview(): Promise<Overview> {
  return readOnly(async (query, { timeZone }) => {
    const since30d = hoursAgo(WINDOW_HOURS['30d'] + 24);
    const since24h = hoursAgo(WINDOW_HOURS['24h']);

    // Only users who still exist: subscription rows outlive deleted accounts.
    const [totals] = await query<OverviewTotals>(
      `with act as materialized (
         select a.user_id, a.at
         from (${USER_ACTIVITY_SINCE_1}) a
         join auth.users u on u.id = a.user_id
       )
       select
         (select count(*) from auth.users)::int as total_users,
         (select count(*) from auth.users where created_at >= now() - interval '24 hours')::int as new_24h,
         (select count(*) from auth.users where created_at >= now() - interval '7 days')::int as new_7d,
         (select count(distinct user_id) from act where at >= now() - interval '1 hour')::int as active_1h,
         (select count(distinct user_id) from act where at >= now() - interval '24 hours')::int as active_24h,
         (select count(distinct user_id) from act where at >= now() - interval '7 days')::int as active_7d,
         (select count(distinct user_id) from act where at >= now() - interval '30 days')::int as active_30d,
         (select count(*) from public.profiles p join auth.users u on u.id = p.user_id
            where p.onboarding_completed_at is not null)::int as onboarded,
         (select count(*) from auth.users where is_anonymous)::int as anonymous`,
      [since30d],
    );

    const plans = await query<PlanCount>(
      `select x.plan, count(*)::int as users,
              count(*) filter (where x.will_renew = false and x.plan in ('premium', 'trial'))::int as renew_off
       from (
         select ${PLAN_SQL} as plan, s.will_renew
         from public.subscription_state s
         join auth.users u on u.id = s.user_id
       ) x
       group by x.plan`,
    );

    // Buckets are cut in the admin's time zone, so "today" and the hour
    // labels mean what she expects even where the offset is not whole hours.
    const hourly = await query<HourBucket>(
      `with act as materialized (
         select a.user_id, a.at from (${USER_ACTIVITY_SINCE_1}) a
       ),
       hours as (
         select (gs at time zone $2::text) as h
         from generate_series(
           date_trunc('hour', now() at time zone $2::text) - interval '23 hours',
           date_trunc('hour', now() at time zone $2::text),
           interval '1 hour'
         ) gs
       )
       select hours.h as hour,
              count(distinct act.user_id)::int as users,
              count(act.user_id)::int as events
       from hours
       left join act on act.at >= hours.h and act.at < hours.h + interval '1 hour'
       group by hours.h
       order by hours.h`,
      [since24h, timeZone],
    );

    const daily = await query<DayBucket>(
      `with act as materialized (
         select a.user_id, a.at from (${USER_ACTIVITY_SINCE_1}) a
       ),
       days as (
         select gs::date as d
         from generate_series(
           ((now() at time zone $2::text)::date - 29)::timestamp,
           ((now() at time zone $2::text)::date)::timestamp,
           interval '1 day'
         ) gs
       ),
       active_days as (
         select (act.at at time zone $2::text)::date as d, count(distinct act.user_id)::int as active
         from act group by 1
       ),
       signup_days as (
         select (u.created_at at time zone $2::text)::date as d, count(*)::int as signups
         from auth.users u where u.created_at >= $1::timestamptz group by 1
       )
       select to_char(days.d, 'YYYY-MM-DD') as day,
              coalesce(ad.active, 0) as active,
              coalesce(sd.signups, 0) as signups
       from days
       left join active_days ad on ad.d = days.d
       left join signup_days sd on sd.d = days.d
       order by days.d`,
      [since30d, timeZone],
    );

    const actions24h = await query<ActionCount>(
      `select a.action, count(*)::int as events, count(distinct a.user_id)::int as users
       from (${USER_ACTIVITY_SINCE_1}) a
       group by a.action
       order by users desc, events desc`,
      [since24h],
    );

    // Every artifact, cron-made included: this is pipeline health, not activity.
    const jobs24h = await query<JobHealth>(
      `select j.artifact::text as artifact,
              count(*)::int as total,
              count(*) filter (where j.status = 'succeeded')::int as succeeded,
              count(*) filter (where j.status = 'failed')::int as failed,
              count(*) filter (where j.status in ('queued', 'running', 'retrying', 'qa_failed'))::int as in_flight,
              (percentile_cont(0.5) within group (order by j.latency_ms)
                 filter (where j.status = 'succeeded'))::int as p50_ms
       from public.generation_jobs j
       where j.created_at >= $1::timestamptz
       group by j.artifact
       order by total desc`,
      [since24h],
    );

    const recent = await feedRows(query, {
      since: since24h,
      includeSystem: false,
      action: null,
      limit: 12,
      offset: 0,
    });

    return {
      timeZone,
      generatedAt: new Date().toISOString(),
      totals: totals ?? emptyTotals(),
      plans,
      hourly,
      daily,
      actions24h,
      jobs24h,
      recent: recent.rows,
    };
  });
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
  return readOnly(async (query, { timeZone }) => {
    const result = await feedRows(query, {
      since: hoursAgo(WINDOW_HOURS[params.window]),
      includeSystem: params.includeSystem,
      action: params.action === 'all' ? null : params.action,
      limit: PAGE_SIZE,
      offset: (params.page - 1) * PAGE_SIZE,
    });
    return { timeZone, generatedAt: new Date().toISOString(), pageSize: PAGE_SIZE, ...result };
  });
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
function lastEventCte(userParam?: number): string {
  const union = activityUnionSql(
    userParam === undefined ? { includeSystem: false } : { includeSystem: false, userParam },
  );
  return `last_event as (
  select distinct on (a.user_id) a.user_id, a.at, a.action, a.detail
  from (${union}) a
  order by a.user_id, a.at desc
)`;
}

const USER_ROWS_CTE = `user_rows as (
  select u.id, u.email::text as email, p.name, u.created_at, u.last_sign_in_at,
         u.raw_app_meta_data ->> 'provider' as provider,
         coalesce(u.is_anonymous, false) as is_anonymous,
         p.onboarding_completed_at, p.timezone,
         ${PLAN_SQL} as plan, s.will_renew, s.product_id,
         le.at as last_active_at, le.action as last_action, le.detail as last_action_detail
  from auth.users u
  left join public.profiles p on p.user_id = u.id
  left join public.subscription_state s on s.user_id = u.id
  left join last_event le on le.user_id = u.id
)`;

const SORT_SQL: Record<UserListParams['sort'], string> = {
  last_active: 'r.last_active_at desc nulls last, r.created_at desc',
  newest: 'r.created_at desc',
  oldest: 'r.created_at asc',
  name: `lower(coalesce(nullif(r.name, ''), r.email)) asc nulls last, r.created_at desc`,
};

const ACTIVE_SQL: Record<Exclude<UserListParams['active'], 'all'>, string> = {
  '24h': `r.last_active_at >= now() - interval '24 hours'`,
  '7d': `r.last_active_at >= now() - interval '7 days'`,
  '30d': `r.last_active_at >= now() - interval '30 days'`,
  dormant: `(r.last_active_at is null or r.last_active_at < now() - interval '30 days')`,
};

export async function listUsers(params: UserListParams): Promise<UserList> {
  const values: unknown[] = [];
  const bind = (value: unknown) => {
    values.push(value);
    return `$${values.length}`;
  };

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

  const limit = bind(PAGE_SIZE);
  const offset = bind((params.page - 1) * PAGE_SIZE);

  return readOnly(async (query, { timeZone }) => {
    const rows = await query<UserRow & { total: number }>(
      `with ${lastEventCte()}, ${USER_ROWS_CTE}
       select r.*, count(*) over ()::int as total
       from user_rows r
       ${conditions.length ? `where ${conditions.join(' and ')}` : ''}
       order by ${SORT_SQL[params.sort]}
       limit ${limit} offset ${offset}`,
      values,
    );

    let total = rows[0]?.total ?? 0;
    if (rows.length === 0 && params.page > 1) {
      const [count] = await query<{ total: number }>(
        `with ${lastEventCte()}, ${USER_ROWS_CTE}
         select count(*)::int as total from user_rows r
         ${conditions.length ? `where ${conditions.join(' and ')}` : ''}`,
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

export interface UserDetail {
  timeZone: string;
  generatedAt: string;
  profile: UserProfile;
  subscription: SubscriptionDetail | null;
  counts: UserCounts;
  sessions: SessionInfo[];
  jobs: JobRow[];
  prefs: NotificationPrefs | null;
  timeline: TimelineEvent[];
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

export async function getUser(id: string): Promise<UserDetail | null> {
  if (!isUuid(id)) return null;

  return readOnly(async (query, { timeZone }) => {
    const [profile] = await query<UserProfile>(
      `with ${lastEventCte(1)}, ${USER_ROWS_CTE}
       select r.*, p.pronoun, p.arrival_time::text as arrival_time, p.voice_id,
              p.updated_at as profile_updated_at, u.email_confirmed_at,
              array(select jsonb_array_elements_text(coalesce(u.raw_app_meta_data -> 'providers', '[]'::jsonb))) as providers
       from user_rows r
       join auth.users u on u.id = r.id
       left join public.profiles p on p.user_id = r.id
       where r.id = $1::uuid`,
      [id],
    );
    if (!profile) return null;

    const [subscription] = await query<SubscriptionDetail>(
      `select entitlement::text as entitlement, product_id, period_type::text as period_type,
              expires_at, will_renew, lapsed_at, last_event, last_event_at, rc_app_user_id, updated_at,
              is_sandbox,
              exists (select 1 from public.internal_accounts ia where ia.user_id = $1::uuid) as is_internal,
              (select ia.note from public.internal_accounts ia where ia.user_id = $1::uuid) as internal_note
       from public.subscription_state where user_id = $1::uuid`,
      [id],
    );

    const userActivity = activityUnionSql({ includeSystem: false, userParam: 1, sinceParam: 2 });
    const [counts] = await query<UserCounts>(
      `select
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
         (select count(distinct (a.at at time zone $3::text)::date) from (${userActivity}) a)::int as active_days_30`,
      [id, hoursAgo(WINDOW_HOURS['30d']), timeZone],
    );

    // to_jsonb keeps this working across GoTrue versions: columns such as
    // `refreshed_at` and `user_agent` were added over time.
    const sessionRows = await query<{ s: Record<string, unknown>; last_refresh: string | null }>(
      `select to_jsonb(s) as s,
              (select max(rt.created_at) from auth.refresh_tokens rt
                 where rt.session_id = s.id) as last_refresh
       from auth.sessions s
       where s.user_id = $1::uuid
       order by s.created_at desc
       limit 10`,
      [id],
    );
    const sessions: SessionInfo[] = sessionRows.map(({ s, last_refresh }) => {
      const seen = [last_refresh, jsonTimestamp(s.refreshed_at), jsonTimestamp(s.updated_at)]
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

    const jobs = await query<JobRow>(
      `select id, artifact::text as artifact, status::text as status, attempt,
              left(error, 240) as error, latency_ms, created_at, finished_at
       from public.generation_jobs
       where user_id = $1::uuid
       order by created_at desc
       limit 20`,
      [id],
    );

    const [prefs] = await query<NotificationPrefs>(
      `select arrival_enabled, affirmation_nudge::text as affirmation_nudge, softened, ignored_arrival_count
       from public.notification_prefs where user_id = $1::uuid`,
      [id],
    );

    const timeline = await query<TimelineEvent>(
      `select a.at, a.action, a.detail
       from (${activityUnionSql({ includeSystem: true, userParam: 1 })}) a
       order by a.at desc
       limit 150`,
      [id],
    );

    return {
      timeZone,
      generatedAt: new Date().toISOString(),
      profile,
      subscription: subscription ?? null,
      counts: counts ?? emptyCounts(),
      sessions,
      jobs,
      prefs: prefs ?? null,
      timeline,
    };
  });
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

export async function getAppConfigs(): Promise<AppConfigs | null> {
  return readOnly(async (query, { timeZone }) => {
    const [exists] = await query<{ ok: boolean }>(
      `select to_regclass('public.app_config') is not null as ok`,
    );
    if (!exists?.ok) return null;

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
  });
}

// ---------------------------------------------------------------------------
// Support messages
// ---------------------------------------------------------------------------

export interface SupportMessageRow {
  id: string;
  user_id: string;
  message: string;
  reply_email: string | null;
  platform: string | null;
  app_version: string | null;
  created_at: string;
  /** The account behind the message; null when it is anonymous. */
  account_email: string | null;
  name: string | null;
  is_anonymous: boolean;
}

export interface SupportMessages {
  timeZone: string;
  generatedAt: string;
  rows: SupportMessageRow[];
  total: number;
  /** Messages in the last 7 days, regardless of the search. */
  lastWeek: number;
  pageSize: number;
}

/**
 * Support & Connect messages, newest first. Null when the table does not exist
 * yet (the migration has not reached this database), so the page can say so.
 */
export async function getSupportMessages(params: SupportParams): Promise<SupportMessages | null> {
  const values: unknown[] = [];
  const bind = (value: unknown) => {
    values.push(value);
    return `$${values.length}`;
  };

  let where = '';
  if (params.q) {
    const pattern = bind(likePattern(params.q));
    where = `where (m.message ilike ${pattern} escape '\\'
               or m.reply_email ilike ${pattern} escape '\\'
               or u.email ilike ${pattern} escape '\\')`;
  }
  const limit = bind(PAGE_SIZE);
  const offset = bind((params.page - 1) * PAGE_SIZE);

  return readOnly(async (query, { timeZone }) => {
    const [exists] = await query<{ ok: boolean }>(
      `select to_regclass('public.support_messages') is not null as ok`,
    );
    if (!exists?.ok) return null;

    const rows = await query<SupportMessageRow & { total: number }>(
      `select m.id, m.user_id, m.message, m.reply_email, m.platform, m.app_version, m.created_at,
              u.email::text as account_email, p.name,
              coalesce(u.is_anonymous, false) as is_anonymous,
              count(*) over ()::int as total
         from public.support_messages m
         left join auth.users u on u.id = m.user_id
         left join public.profiles p on p.user_id = m.user_id
         ${where}
        order by m.created_at desc
        limit ${limit} offset ${offset}`,
      values,
    );
    const [week] = await query<{ n: number }>(
      `select count(*)::int as n from public.support_messages
        where created_at >= now() - interval '7 days'`,
    );

    return {
      timeZone,
      generatedAt: new Date().toISOString(),
      rows: rows.map(({ total: _total, ...row }) => row),
      total: rows[0]?.total ?? 0,
      lastWeek: week?.n ?? 0,
      pageSize: PAGE_SIZE,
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
    const [exists] = await query<{ ok: boolean }>(
      `select to_regclass('public.support_messages') is not null as ok`,
    );
    if (!exists?.ok) return { status: 'missing-table' };

    const rows = await query<WebSupportMessageRow & { total: number }>(
      `select m.id, m.name, m.email, m.category, m.message, m.source, m.country, m.created_at,
              count(*) over ()::int as total
         from public.support_messages m
         ${where}
        order by m.created_at desc
        limit ${limit} offset ${offset}`,
      values,
    );
    const [week] = await query<{ n: number }>(
      `select count(*)::int as n from public.support_messages
        where created_at >= now() - interval '7 days'`,
    );

    return {
      status: 'ok',
      timeZone,
      generatedAt: new Date().toISOString(),
      rows: rows.map(({ total: _total, ...row }) => row),
      total: rows[0]?.total ?? 0,
      lastWeek: week?.n ?? 0,
      pageSize: PAGE_SIZE,
    };
  });
  return result ?? { status: 'unconfigured' };
}

// ---------------------------------------------------------------------------
// User data (what she shared)
// ---------------------------------------------------------------------------

/** Lists are capped so one heavy account cannot stall the page. */
export const USER_DATA_LIMITS = {
  answers: 500,
  memories: 200,
  gratitude: 100,
  moments: 60,
  affirmations: 100,
} as const;

export interface UserData {
  timeZone: string;
  generatedAt: string;
  header: {
    id: string;
    email: string | null;
    name: string | null;
    plan: PlanStatus;
    onboarding_completed_at: string | null;
  };
  answers: { screen_id: string; answer: unknown; skipped: boolean; created_at: string }[];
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
  memories: {
    id: string;
    content: string;
    verbatim: string | null;
    emotional_weight: number;
    use_count: number;
    excluded: boolean;
    expires_at: string | null;
    last_used_at: string | null;
    created_at: string;
  }[];
  phrases: { phrase: string; use_count: number }[];
  neverInclude: string[];
  gratitude: {
    id: string;
    entry: string;
    prompt_shown: string | null;
    entry_date: string;
    created_at: string;
  }[];
  moments: {
    id: string;
    type: string;
    status: string;
    title: string | null;
    body: string | null;
    desire_text: string | null;
    duration_ms: number | null;
    favorited_at: string | null;
    created_at: string;
  }[];
  affirmations: {
    id: string;
    text: string;
    kind: string;
    goal_area: string | null;
    why_line: string | null;
    revealed_at: string | null;
    saved_at: string | null;
    created_at: string;
  }[];
}

export async function getUserData(id: string): Promise<UserData | null> {
  if (!isUuid(id)) return null;

  return readOnly(async (query, { timeZone }) => {
    const [header] = await query<UserData['header']>(
      `select u.id, u.email, p.name, p.onboarding_completed_at, ${PLAN_SQL} as plan
       from auth.users u
       left join public.profiles p on p.user_id = u.id
       left join public.subscription_state s on s.user_id = u.id
       where u.id = $1::uuid`,
      [id],
    );
    if (!header) return null;

    const answers = await query<UserData['answers'][number]>(
      `select screen_id, answer, skipped, created_at
       from public.onboarding_answers where user_id = $1::uuid
       order by created_at desc limit ${USER_DATA_LIMITS.answers}`,
      [id],
    );

    const [profile] = await query<NonNullable<UserData['profile']>>(
      `select name, pronoun, feeling, values, struggle, self_description, dream_home, dream_city,
              free_text_note, arrival_time::text as arrival_time, timezone
       from public.profiles where user_id = $1::uuid`,
      [id],
    );

    const people = await query<UserData['people'][number]>(
      `select id, name, descriptor, active, created_at
       from public.people where user_id = $1::uuid order by active desc, created_at`,
      [id],
    );

    const memories = await query<UserData['memories'][number]>(
      `select id, content, verbatim, emotional_weight, use_count, excluded, expires_at,
              last_used_at, created_at
       from public.memory_items where user_id = $1::uuid and deleted_at is null
       order by created_at desc limit ${USER_DATA_LIMITS.memories}`,
      [id],
    );

    const phrases = await query<UserData['phrases'][number]>(
      `select phrase, use_count from public.exact_phrases
       where user_id = $1::uuid order by created_at`,
      [id],
    );

    const never = await query<{ term: string }>(
      `select term from public.never_include where user_id = $1::uuid order by created_at`,
      [id],
    );

    const gratitude = await query<UserData['gratitude'][number]>(
      `select id, entry, prompt_shown, entry_date::text as entry_date, created_at
       from public.gratitude_entries where user_id = $1::uuid
       order by entry_date desc, created_at desc limit ${USER_DATA_LIMITS.gratitude}`,
      [id],
    );

    const moments = await query<UserData['moments'][number]>(
      `select id, type::text as type, status::text as status, title, body, desire_text,
              duration_ms, favorited_at, created_at
       from public.moments where user_id = $1::uuid and status <> 'replaced'
       order by created_at desc limit ${USER_DATA_LIMITS.moments}`,
      [id],
    );

    const affirmations = await query<UserData['affirmations'][number]>(
      `select id, text, kind::text as kind, goal_area, why_line, revealed_at, saved_at, created_at
       from public.affirmations
       where user_id = $1::uuid and (revealed_at is not null or saved_at is not null)
       order by (saved_at is null), coalesce(saved_at, revealed_at) desc
       limit ${USER_DATA_LIMITS.affirmations}`,
      [id],
    );

    return {
      timeZone,
      generatedAt: new Date().toISOString(),
      header,
      answers,
      profile: profile ?? null,
      people,
      memories,
      phrases,
      neverInclude: never.map((n) => n.term),
      gratitude,
      moments,
      affirmations,
    };
  });
}
