/**
 * Test users page (#62): the shapes the backend's admin API returns, the
 * words the page uses for them, and the small rules the page applies.
 *
 * Pure, so it runs under `node --test` and in the browser. The SAFETY rules
 * live in the backend (apps/backend/src/admin/sandbox-rules.ts) and are
 * checked there on every request; nothing here can allow what the backend
 * refuses.
 */

export const CANDIDATE_FILTERS = ['all', 'sandbox', 'internal', 'both'] as const;
export type CandidateFilter = (typeof CANDIDATE_FILTERS)[number];

export const FILTER_LABELS: Record<CandidateFilter, string> = {
  all: 'All test users',
  sandbox: 'Sandbox purchase',
  internal: 'Internal account',
  both: 'Both',
};

export type PurgeMode = 'delete' | 'reset';

export interface PurgeOptions {
  llmUsage: boolean;
  installs: boolean;
  revenueCat: boolean;
}

/** Mirrors the backend: 50 per run, 5 per request (each well under a 60 s proxy timeout). */
export const MAX_USERS_PER_RUN = 50;
export const MAX_USERS_PER_CHUNK = 5;
export const CANDIDATE_PAGE_SIZE = 50;

export interface Candidate {
  userId: string;
  email: string | null;
  name: string | null;
  createdAt: string;
  lastSignInAt: string | null;
  isSandbox: boolean;
  isInternal: boolean;
  internalNote: string | null;
  entitlement: string | null;
  periodType: string | null;
  expiresAt: string | null;
  productId: string | null;
}

export interface CandidateList {
  total: number;
  limit: number;
  offset: number;
  users: Candidate[];
}

export interface PreviewUser extends Candidate {
  allowed: boolean;
  blockedReason: string | null;
  warnings: string[];
  counts: Record<string, number>;
  storageFiles: number;
  storageFilesCapped: boolean;
}

export interface Preview {
  mode: PurgeMode;
  options: PurgeOptions;
  users: PreviewUser[];
  notFound: string[];
  allowedCount: number;
  token: string | null;
  expiresAt: string | null;
  confirmPhrase: string | null;
}

export interface UserResult {
  userId: string;
  ok: boolean;
  outcome: string;
  counts: Record<string, number>;
}

export interface ExecuteResult {
  actionId: string;
  status: 'running' | 'completed' | 'partial' | 'failed';
  results: UserResult[];
}

/** Why the backend refused someone. */
export const BLOCK_LABELS: Record<string, string> = {
  not_a_candidate: 'No longer a test user (no sandbox purchase, not internal).',
  live_production_purchase:
    'RevenueCat shows a live REAL purchase. Not deleted. If this really is the team, mark the account internal first.',
  purchase_check_unavailable:
    'RevenueCat could not be checked, so a real purchase can’t be ruled out. Try again later.',
  no_sandbox_purchase: 'There is no sandbox purchase to remove.',
};

export const WARNING_LABELS: Record<string, string> = {
  internal_with_live_production_purchase:
    'Internal account with a live real purchase. Deleting the account doesn’t cancel the store subscription.',
  production_history_in_revenuecat:
    'Has real purchase history in RevenueCat; deleting the account removes it from RevenueCat too.',
  sandbox_still_active:
    'The sandbox subscription is still active, so the app’s next check may mark it premium (sandbox) again.',
  revenuecat_kept:
    'RevenueCat customer kept: it has real purchase history, which deleting would erase.',
};

export const OUTCOME_LABELS: Record<string, string> = {
  deleted: 'Deleted',
  already_deleted: 'Already deleted',
  reset: 'Sandbox purchase removed',
  already_reset: 'Already removed',
  deletion_failed: 'Deletion failed (see backend log). Safe to run again.',
  reset_failed: 'Reset failed (see backend log). Safe to run again.',
  ...BLOCK_LABELS,
};

/** Table names as an admin reads them, in the order a deletion removes them. */
export const TABLE_LABELS: Record<string, string> = {
  generation_jobs: 'Generation jobs',
  favorites: 'Favorites',
  notification_sends: 'Notifications sent',
  notification_tokens: 'Push tokens',
  notification_prefs: 'Notification settings',
  user_devices: 'Device links',
  exact_phrases: 'Exact phrases',
  memory_items: 'Memories',
  never_include: 'Never-mention items',
  gratitude_entries: 'Gratitude entries',
  people: 'People',
  moments: 'Moments',
  affirmations: 'Affirmations',
  usage_credits: 'Usage credits',
  support_messages: 'Support messages',
  onboarding_answers: 'Onboarding answers',
  subscription_state: 'Subscription',
  profiles: 'Profile',
  internal_accounts: 'Internal flag',
  llm_usage: 'LLM usage rows',
  app_installs: 'App installs (only theirs)',
  storage_files: 'Audio files',
};

export function tableLabel(table: string): string {
  return TABLE_LABELS[table] ?? table;
}

/** Non-zero counts only, labelled, in deletion order. */
export function describeCounts(counts: Record<string, number>): { label: string; count: number }[] {
  const order = Object.keys(TABLE_LABELS);
  return Object.entries(counts)
    .filter(([, count]) => count > 0)
    .sort(([a], [b]) => {
      const ia = order.indexOf(a);
      const ib = order.indexOf(b);
      return (ia === -1 ? order.length : ia) - (ib === -1 ? order.length : ib);
    })
    .map(([table, count]) => ({ label: tableLabel(table), count }));
}

export function totalRows(user: Pick<PreviewUser, 'counts' | 'storageFiles'>): number {
  return Object.values(user.counts).reduce((sum, n) => sum + n, 0) + user.storageFiles;
}

/** Splits ids into request-sized chunks, keeping order. */
export function chunk<T>(items: readonly T[], size: number = MAX_USERS_PER_CHUNK): T[][] {
  if (!Number.isInteger(size) || size < 1) throw new Error('chunk size must be a positive integer');
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/** Same phrase the backend checks. */
export function confirmPhrase(mode: PurgeMode, count: number): string {
  return `${mode === 'delete' ? 'DELETE' : 'RESET'} ${count} ${count === 1 ? 'USER' : 'USERS'}`;
}

/** The typed phrase matches, ignoring outer spaces but not case. */
export function confirmMatches(typed: string, expected: string | null): boolean {
  return expected !== null && typed.trim() === expected;
}

/** Why each user is a candidate, for the list. */
export function candidateReasons(user: Pick<Candidate, 'isSandbox' | 'isInternal'>): string[] {
  const reasons: string[] = [];
  if (user.isSandbox) reasons.push('Sandbox purchase');
  if (user.isInternal) reasons.push('Internal');
  return reasons;
}

/** Only the options that mean something in this mode (the backend refuses the rest). */
export function optionsFor(mode: PurgeMode, options: PurgeOptions): PurgeOptions {
  return mode === 'delete'
    ? { llmUsage: options.llmUsage, installs: options.installs, revenueCat: false }
    : { llmUsage: false, installs: false, revenueCat: options.revenueCat };
}

export function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

type RawSearchParams = Record<string, string | string[] | undefined>;

export interface TestUserParams {
  filter: CandidateFilter;
  page: number;
}

export function parseTestUserParams(raw: RawSearchParams): TestUserParams {
  const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const filter = first(raw.filter);
  const page = Number(first(raw.page));
  return {
    filter: (CANDIDATE_FILTERS as readonly string[]).includes(filter ?? '')
      ? (filter as CandidateFilter)
      : 'all',
    page: Number.isSafeInteger(page) && page >= 1 && page <= 10_000 ? page : 1,
  };
}
