/**
 * What counts as "activity", and how to read it out of the database.
 *
 * Nothing in Aura writes a dedicated activity log. `profiles.last_active_at`
 * only tracks sign-ins and session refreshes (`sync_last_active`, every 15
 * minutes), which is too coarse for the dashboard. So activity is DERIVED:
 * every user-initiated write the app already makes leaves
 * a timestamp behind (a revealed affirmation, a gratitude entry, a refreshed
 * session, a requested letter…), and the union of those timestamps is her
 * activity log. "Last active" is the newest of them.
 *
 * Two kinds of event:
 *   - user   — she did something in the app. These decide "last active" and
 *              every active-user count.
 *   - system — something happened TO her account (a push was sent, the backend
 *              re-read her subscription, the store renewed or expired her
 *              plan). Listed apart from her own actions, never counted as
 *              activity.
 *
 * Work the cron does on her behalf (the pregenerated daily moment, milestone
 * and winback letters) is deliberately absent: it says nothing about whether
 * she opened the app.
 *
 * This module is pure — no database, no Next — so the SQL it builds is unit
 * tested directly (activity.test.ts).
 */

export type ActionGroup =
  | 'account'
  | 'onboarding'
  | 'profile'
  | 'generation'
  | 'listening'
  | 'affirmations'
  | 'gratitude'
  | 'notifications'
  | 'billing';

export interface ActionInfo {
  label: string;
  group: ActionGroup;
  /** True for events that happen TO the account rather than BY her. */
  system: boolean;
}

export const ACTIONS = {
  signed_up: { label: 'Created an account', group: 'account', system: false },
  signed_in: { label: 'Signed in', group: 'account', system: false },
  app_active: { label: 'Used the app', group: 'account', system: false },
  onboarding_answered: { label: 'Answered onboarding', group: 'onboarding', system: false },
  onboarding_completed: { label: 'Finished onboarding', group: 'onboarding', system: false },
  offlimits_answered: {
    label: 'Chose off-limits topics in onboarding',
    group: 'onboarding',
    system: false,
  },
  people_answered: { label: 'Named people in onboarding', group: 'onboarding', system: false },
  profile_updated: { label: 'Edited their profile', group: 'profile', system: false },
  memory_edited: { label: 'Edited a memory', group: 'profile', system: false },
  person_added: { label: 'Added a person', group: 'profile', system: false },
  never_include_added: { label: 'Added a never-include word', group: 'profile', system: false },
  letter_requested: { label: 'Requested their letter', group: 'generation', system: false },
  manifest_requested: { label: 'Manifested a desire', group: 'generation', system: false },
  refine_requested: { label: 'Refined a moment', group: 'generation', system: false },
  guided_affirmation_requested: {
    label: 'Used the guided studio',
    group: 'generation',
    system: false,
  },
  moment_played: { label: 'Played a moment', group: 'listening', system: false },
  moment_completed: { label: 'Finished a moment', group: 'listening', system: false },
  moment_favorited: { label: 'Kept a moment', group: 'listening', system: false },
  favorite_added: { label: 'Added a favorite', group: 'listening', system: false },
  affirmation_revealed: { label: 'Revealed an affirmation', group: 'affirmations', system: false },
  affirmation_saved: { label: 'Saved an affirmation', group: 'affirmations', system: false },
  gratitude_written: { label: 'Wrote a gratitude entry', group: 'gratitude', system: false },
  notification_opened: { label: 'Opened a notification', group: 'notifications', system: false },
  push_enabled: { label: 'Turned on notifications', group: 'notifications', system: false },
  paywall: { label: 'On the paywall', group: 'billing', system: false },
  subscription_app: { label: 'Subscription (in app)', group: 'billing', system: false },
  notification_sent: { label: 'Was sent a notification', group: 'notifications', system: true },
  subscription_sync: { label: 'Synced subscription', group: 'billing', system: true },
  subscription_store: { label: 'Subscription (store)', group: 'billing', system: true },
} as const satisfies Record<string, ActionInfo>;

export type ActionKey = keyof typeof ACTIONS;

export const ACTION_KEYS = Object.keys(ACTIONS) as ActionKey[];

export const SYSTEM_ACTION_KEYS = ACTION_KEYS.filter((key) => ACTIONS[key].system);

export function isActionKey(value: string): value is ActionKey {
  return Object.hasOwn(ACTIONS, value);
}

/** Never throws on an unknown key — a newer action must not break the page. */
export function actionInfo(key: string): ActionInfo {
  return isActionKey(key)
    ? ACTIONS[key]
    : { label: key.replaceAll('_', ' '), group: 'account', system: false };
}

/**
 * Subscription events SHE causes: a purchase made on the paywall. Everything
 * else in `subscription_state.last_event` is a sync (below) or the store
 * (RENEWAL, CANCELLATION, EXPIRATION, BILLING_ISSUE, TRANSFER…)
 * acting on its own schedule — she may not have opened the app at all.
 */
export const APP_SUBSCRIPTION_EVENTS = [
  'INITIAL_PURCHASE',
  'NON_RENEWING_PURCHASE',
  'PRODUCT_CHANGE',
  // Razorpay: the two a person causes at checkout. (A webhook can write them too, so app
  // activity is over-counted slightly; accepted.) Renewals, halts, cancels and
  // refunds are the processor acting on its own schedule, like the store's.
  'RAZORPAY_TRIAL',
  'RAZORPAY_ACTIVATED',
] as const;

/**
 * The backend re-reading her subscription from RevenueCat. The app can ask for
 * it, but so do the scheduler (its premium check before each daily moment, the
 * nightly expiry pass) and store webhooks, and the row doesn't say which. So a
 * sync never proves she was in the app: counting it made people look active
 * whenever a cron job checked their plan.
 */
export const SYNC_SUBSCRIPTION_EVENTS = [
  'STOREKIT_DIRECT_SYNC',
  'SYNC',
  'SYNC_CANCELLED',
  'SYNC_FREE',
] as const;

const SUBSCRIPTION_EVENT_LABELS: Record<string, string> = {
  INITIAL_PURCHASE: 'Started a subscription',
  NON_RENEWING_PURCHASE: 'Made a one-time purchase',
  PRODUCT_CHANGE: 'Changed plan',
  STOREKIT_DIRECT_SYNC: 'Synced purchase from the App Store',
  SYNC: 'Synced subscription',
  SYNC_CANCELLED: 'Synced subscription (auto-renew off)',
  SYNC_FREE: 'Synced subscription (no active plan)',
  RENEWAL: 'Subscription renewed',
  CANCELLATION: 'Turned off auto-renew',
  UNCANCELLATION: 'Turned auto-renew back on',
  EXPIRATION: 'Subscription expired',
  BILLING_ISSUE: 'Billing issue',
  TRANSFER: 'Subscription transferred',
  // Razorpay (Android in India, Google Play user choice billing): every
  // last_event the backend's razorpay-billing.service.ts writes.
  RAZORPAY_TRIAL: 'Started a trial (Razorpay)',
  RAZORPAY_ACTIVATED: 'Subscribed (Razorpay)',
  RAZORPAY_RENEWAL: 'Renewed (Razorpay)',
  RAZORPAY_RESUMED: 'Payments resumed (Razorpay)',
  RAZORPAY_PAYMENT_PENDING: 'Razorpay payment pending',
  RAZORPAY_HALTED: 'Razorpay payments failed',
  RAZORPAY_CANCELLED: 'Cancelled (Razorpay)',
  RAZORPAY_REFUND: 'Refunded (Razorpay)',
};

/**
 * What she did on the post-letter paywall (`paywall_events`, app 2026-12-02+).
 * The detail is `event` or `event:sku-or-reason`.
 */
export const PAYWALL_EVENT_LABELS: Record<string, string> = {
  reached: 'Reached the paywall (after the letter, no trial yet)',
  opened: 'Landed on the paywall',
  plan_tapped: 'Paywall: tapped a plan',
  cancelled: 'Paywall: closed the payment sheet',
  failed: "Paywall: payment didn't go through",
  purchased: 'Paywall: started a trial or subscription',
  restore_tapped: 'Paywall: tapped Restore',
  closed: 'Paywall: left it',
};

/** aura_premium_annual (or …:annual) → Annual. */
export function planName(sku: string): string {
  const s = sku.toLowerCase();
  if (s.includes('annual') || s.includes('year')) return 'Annual';
  if (s.includes('month')) return 'Monthly';
  if (s.includes('week')) return 'Weekly';
  return sku;
}

/** `app_active` detail when she has finished onboarding but never bought: the
 * hard paywall is all she can see. */
export const AT_PAYWALL = 'at_paywall';

const JOB_STATUS_LABELS: Record<string, string> = {
  queued: 'queued',
  running: 'running',
  retrying: 'retrying',
  qa_failed: 'failed QA',
  succeeded: 'delivered',
  failed: 'failed',
};

const PROVIDER_LABELS: Record<string, string> = {
  google: 'Google',
  apple: 'Apple',
  email: 'email',
  anonymous: 'anonymous',
};

/**
 * One line describing an event — the action's label, with its detail column
 * folded in where it adds something ("Opened a notification · arrival").
 */
export function describeAction(action: string, detail: string | null): string {
  const info = actionInfo(action);
  if (!detail) return info.label;

  switch (action) {
    case 'subscription_app':
    case 'subscription_sync':
    case 'subscription_store':
      return SUBSCRIPTION_EVENT_LABELS[detail] ?? `Subscription: ${humanize(detail)}`;
    case 'signed_in':
      return `Signed in with ${PROVIDER_LABELS[detail] ?? detail}`;
    case 'app_active':
      return detail === AT_PAYWALL ? 'Opened the app · at the paywall' : info.label;
    case 'paywall': {
      const [event = '', sku] = detail.split(':', 2);
      const label = PAYWALL_EVENT_LABELS[event] ?? `Paywall: ${humanize(event)}`;
      return sku ? `${label} · ${planName(sku)}` : label;
    }
    case 'onboarding_answered':
      return `Answered onboarding (${detail} ${detail === '1' ? 'answer' : 'answers'})`;
    case 'offlimits_answered':
      return `${info.label} (${detail})`;
    case 'people_answered':
      return `${info.label} (${detail} ${detail === '1' ? 'person' : 'people'})`;
    case 'letter_requested':
    case 'manifest_requested':
    case 'refine_requested':
    case 'guided_affirmation_requested':
      return `${info.label} · ${JOB_STATUS_LABELS[detail] ?? detail}`;
    default:
      return `${info.label} · ${humanize(detail)}`;
  }
}

function humanize(value: string): string {
  return value.replaceAll('_', ' ').toLowerCase();
}

// ---------------------------------------------------------------------------
// SQL
// ---------------------------------------------------------------------------

export interface ActivityFilter {
  /** Placeholder index ($n) of a timestamptz lower bound, or none. */
  sinceParam?: number;
  /** Placeholder index ($n) of a user id, or none. */
  userParam?: number;
  /** Include system events (notifications sent, subscription syncs, store-side billing). */
  includeSystem: boolean;
}

/**
 * Builds the WHERE clause for one source. Each source filters on its OWN
 * timestamp and user columns, so the planner can use the per-table indexes
 * instead of filtering a materialised union after the fact.
 */
type Where = (atCol: string, userCol: string) => string;

interface Source {
  /** The action(s) this source can emit — used to skip system sources. */
  actions: readonly ActionKey[];
  sql: (where: Where) => string;
}

/**
 * She finished onboarding, is not an internal account, and has never had a
 * store product: on the hard paywall, that is the only screen she can reach.
 */
const STUCK_AT_PAYWALL = (userCol: string, atCol?: string) =>
  `exists (select 1 from public.profiles pp
            where pp.user_id = ${userCol} and pp.onboarding_completed_at is not null
              ${atCol ? `and ${atCol} >= pp.onboarding_completed_at` : ''})
   and not exists (select 1 from public.subscription_state ss
                    where ss.user_id = ${userCol} and ss.product_id is not null)
   and not exists (select 1 from public.internal_accounts ia where ia.user_id = ${userCol})`;

const userJobArtifacts = `('letter', 'ondemand', 'refine', 'affirmation_guided')`;
const sqlList = (events: readonly string[]) => `(${events.map((e) => `'${e}'`).join(', ')})`;
const appSubscriptionEvents = sqlList(APP_SUBSCRIPTION_EVENTS);
const syncSubscriptionEvents = sqlList(SYNC_SUBSCRIPTION_EVENTS);

/**
 * Every source yields exactly (user_id uuid, at timestamptz, action text,
 * detail text). Details never carry what she WROTE — no gratitude text, no
 * letter body, no names — only the kind of thing she did.
 */
const SOURCES: readonly Source[] = [
  {
    actions: ['signed_up'],
    sql: (w) =>
      `select u.id as user_id, u.created_at as at, 'signed_up'::text as action, null::text as detail
       from auth.users u where ${w('u.created_at', 'u.id')}`,
  },
  {
    actions: ['signed_in'],
    sql: (w) =>
      `select u.id, u.last_sign_in_at, 'signed_in', u.raw_app_meta_data ->> 'provider'
       from auth.users u where ${w('u.last_sign_in_at', 'u.id')}`,
  },
  {
    // "She was here": the app refreshes her Supabase session roughly hourly
    // while it is open, and on the first open after the token expired. Newer
    // GoTrue stamps the session row itself (`refreshed_at` — a UTC `timestamp`
    // without zone — and `updated_at`); older GoTrue mints a refresh_tokens row
    // per refresh instead. The newest of all of them, per session (one per
    // signed-in device), covers both.
    actions: ['app_active'],
    sql: (w) =>
      `select x.user_id, x.at, 'app_active',
              case when ${STUCK_AT_PAYWALL('x.user_id', 'x.at')} then text '${AT_PAYWALL}' end
       from (
         select s.user_id,
                greatest(s.refreshed_at at time zone 'UTC', s.updated_at, s.created_at, rt.last_at) as at
         from auth.sessions s
         left join (
           select session_id, max(created_at) as last_at
           from auth.refresh_tokens
           group by session_id
         ) rt on rt.session_id = s.id
       ) x
       where ${w('x.at', 'x.user_id')}`,
  },
  {
    actions: ['onboarding_answered'],
    sql: (w) =>
      `select oa.user_id, max(oa.created_at), 'onboarding_answered', count(*)::text
       from public.onboarding_answers oa where ${w('oa.created_at', 'oa.user_id')}
       group by oa.user_id`,
  },
  {
    actions: ['onboarding_completed'],
    sql: (w) =>
      `select p.user_id, p.onboarding_completed_at, 'onboarding_completed', null
       from public.profiles p where ${w('p.onboarding_completed_at', 'p.user_id')}`,
  },
  {
    // Only edits AFTER onboarding: during onboarding every answer touches the
    // profile, and finishing it stamps updated_at in the same write.
    actions: ['profile_updated'],
    sql: (w) =>
      `select p.user_id, p.updated_at, 'profile_updated', null
       from public.profiles p
       where ${w('p.updated_at', 'p.user_id')}
         and p.onboarding_completed_at is not null
         and p.updated_at > p.onboarding_completed_at + interval '5 seconds'
         -- Until 2026-12-02 the sync-last-active cron (:12/:27/:42/:57) stamped
         -- updated_at with last_active_at; those aren't edits. The migration
         -- 20261202093000 stops it; this hides the ones already written.
         and not (extract(minute from p.updated_at at time zone 'UTC') in (12, 27, 42, 57)
                  and extract(second from p.updated_at) < 5)`,
  },
  {
    actions: ['memory_edited'],
    sql: (w) =>
      `select m.user_id, m.updated_at, 'memory_edited', m.category::text
       from public.memory_items m
       where ${w('m.updated_at', 'm.user_id')} and m.source = 'profile_edit'`,
  },
  // People and never-include words come from two places. Onboarding's people
  // and off-limits answers each write a whole list at once (12 topics land as
  // 12 rows within a second or two), so everything written before she
  // finished onboarding is ONE answer with a count. Afterwards she adds them
  // one at a time from Profile, and each is its own event.
  {
    actions: ['people_answered'],
    sql: (w) =>
      `select pe.user_id, max(pe.created_at), 'people_answered', count(*)::text
       from public.people pe
       left join public.profiles p on p.user_id = pe.user_id
       where ${w('pe.created_at', 'pe.user_id')}
         and (p.onboarding_completed_at is null or pe.created_at <= p.onboarding_completed_at)
       group by pe.user_id`,
  },
  {
    actions: ['person_added'],
    sql: (w) =>
      `select pe.user_id, pe.created_at, 'person_added', null
       from public.people pe
       join public.profiles p on p.user_id = pe.user_id
       where ${w('pe.created_at', 'pe.user_id')}
         and pe.created_at > p.onboarding_completed_at`,
  },
  {
    actions: ['offlimits_answered'],
    sql: (w) =>
      `select ni.user_id, max(ni.created_at), 'offlimits_answered', count(*)::text
       from public.never_include ni
       left join public.profiles p on p.user_id = ni.user_id
       where ${w('ni.created_at', 'ni.user_id')}
         and (p.onboarding_completed_at is null or ni.created_at <= p.onboarding_completed_at)
       group by ni.user_id`,
  },
  {
    actions: ['never_include_added'],
    sql: (w) =>
      `select ni.user_id, ni.created_at, 'never_include_added', null
       from public.never_include ni
       join public.profiles p on p.user_id = ni.user_id
       where ${w('ni.created_at', 'ni.user_id')}
         and ni.created_at > p.onboarding_completed_at`,
  },
  {
    // Only the artifacts she asks for. `daily` and `affirmation_daily` share
    // their idempotency-key format between the cron and the on-open fallback,
    // so they cannot be attributed to her and are left out.
    actions: [
      'letter_requested',
      'manifest_requested',
      'refine_requested',
      'guided_affirmation_requested',
    ],
    sql: (w) =>
      `select j.user_id, j.created_at,
         case j.artifact
           when 'letter' then 'letter_requested'
           when 'ondemand' then 'manifest_requested'
           when 'refine' then 'refine_requested'
           else 'guided_affirmation_requested'
         end,
         j.status::text
       from public.generation_jobs j
       where ${w('j.created_at', 'j.user_id')} and j.artifact in ${userJobArtifacts}`,
  },
  {
    actions: ['moment_played'],
    sql: (w) =>
      `select mo.user_id, mo.played_at, 'moment_played', mo.type::text
       from public.moments mo where ${w('mo.played_at', 'mo.user_id')}`,
  },
  {
    actions: ['moment_completed'],
    sql: (w) =>
      `select mo.user_id, mo.completed_at, 'moment_completed', mo.type::text
       from public.moments mo where ${w('mo.completed_at', 'mo.user_id')}`,
  },
  {
    actions: ['moment_favorited'],
    sql: (w) =>
      `select mo.user_id, mo.favorited_at, 'moment_favorited', mo.type::text
       from public.moments mo where ${w('mo.favorited_at', 'mo.user_id')}`,
  },
  {
    actions: ['favorite_added'],
    sql: (w) =>
      `select f.user_id, f.created_at, 'favorite_added', null
       from public.favorites f where ${w('f.created_at', 'f.user_id')}`,
  },
  {
    actions: ['affirmation_revealed'],
    sql: (w) =>
      `select a.user_id, a.revealed_at, 'affirmation_revealed', a.kind::text
       from public.affirmations a where ${w('a.revealed_at', 'a.user_id')}`,
  },
  {
    actions: ['affirmation_saved'],
    sql: (w) =>
      `select a.user_id, a.saved_at, 'affirmation_saved', a.kind::text
       from public.affirmations a where ${w('a.saved_at', 'a.user_id')}`,
  },
  {
    actions: ['gratitude_written'],
    sql: (w) =>
      `select g.user_id, g.created_at, 'gratitude_written', null
       from public.gratitude_entries g where ${w('g.created_at', 'g.user_id')}`,
  },
  {
    actions: ['notification_opened'],
    sql: (w) =>
      `select ns.user_id, ns.opened_at, 'notification_opened', ns.kind
       from public.notification_sends ns where ${w('ns.opened_at', 'ns.user_id')}`,
  },
  {
    actions: ['push_enabled'],
    sql: (w) =>
      `select nt.user_id, nt.created_at, 'push_enabled', null
       from public.notification_tokens nt where ${w('nt.created_at', 'nt.user_id')}`,
  },
  {
    // Builds before 2026-12-02 log nothing on the paywall. For a user who
    // never bought, the screen after her first letter IS the paywall: show
    // "Reached the paywall" one second after the last thing she did with the
    // letter (created, played, kept), so it reads as her latest step. Users
    // with real paywall_events get those instead. `updated_at` is left out: the
    // backend moves it too (a voice repair rewrites the letter's audio).
    actions: ['paywall'],
    sql: (w) =>
      `select r.user_id, r.at, 'paywall', 'reached'
       from (
         select m.user_id,
                max(greatest(m.created_at, m.played_at, m.completed_at, m.favorited_at))
                  + interval '1 second' as at
         from public.moments m
         where m.type = 'letter' and m.status = 'ready' and m.milestone_day is null
           and ${STUCK_AT_PAYWALL('m.user_id')}
           and not exists (select 1 from public.paywall_events pe0 where pe0.user_id = m.user_id)
         group by m.user_id
       ) r
       where ${w('r.at', 'r.user_id')}`,
  },
  {
    actions: ['paywall'],
    sql: (w) =>
      `select pe.user_id, pe.created_at, 'paywall',
              pe.event || coalesce(':' || pe.sku, '')
       from public.paywall_events pe where ${w('pe.created_at', 'pe.user_id')}`,
  },
  {
    actions: ['subscription_app'],
    sql: (w) =>
      `select s.user_id, s.last_event_at, 'subscription_app', s.last_event
       from public.subscription_state s
       where ${w('s.last_event_at', 's.user_id')} and s.last_event in ${appSubscriptionEvents}`,
  },
  {
    actions: ['notification_sent'],
    sql: (w) =>
      `select ns.user_id, ns.sent_at, 'notification_sent', ns.kind
       from public.notification_sends ns where ${w('ns.sent_at', 'ns.user_id')}`,
  },
  {
    actions: ['subscription_sync'],
    sql: (w) =>
      `select s.user_id, s.last_event_at, 'subscription_sync', s.last_event
       from public.subscription_state s
       where ${w('s.last_event_at', 's.user_id')} and s.last_event in ${syncSubscriptionEvents}`,
  },
  {
    actions: ['subscription_store'],
    sql: (w) =>
      `select s.user_id, s.last_event_at, 'subscription_store', s.last_event
       from public.subscription_state s
       where ${w('s.last_event_at', 's.user_id')}
         and (s.last_event is null
              or (s.last_event not in ${appSubscriptionEvents}
                  and s.last_event not in ${syncSubscriptionEvents}))`,
  },
];

function placeholder(index: number | undefined): number | undefined {
  if (index === undefined) return undefined;
  if (!Number.isInteger(index) || index < 1) {
    throw new Error(`Invalid SQL placeholder index: ${index}`);
  }
  return index;
}

/**
 * The activity log as one `union all` — (user_id, at, action, detail) rows.
 * Only placeholders are interpolated, never values, so callers pass the actual
 * since/user values through the query's parameter array.
 */
export function activityUnionSql(filter: ActivityFilter): string {
  const since = placeholder(filter.sinceParam);
  const user = placeholder(filter.userParam);

  const where: Where = (atCol, userCol) =>
    [
      `${atCol} is not null`,
      since === undefined ? null : `${atCol} >= $${since}::timestamptz`,
      user === undefined ? null : `${userCol} = $${user}::uuid`,
    ]
      .filter((part): part is string => part !== null)
      .join(' and ');

  return SOURCES.filter(
    (source) => filter.includeSystem || source.actions.some((key) => !ACTIONS[key].system),
  )
    .map((source) => `(${source.sql(where)})`)
    .join('\nunion all\n');
}
