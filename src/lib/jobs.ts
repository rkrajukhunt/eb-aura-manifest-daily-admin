/**
 * Generation jobs page (#28, item 3): is the pipeline working, what fails and
 * why, and which users' first moment or Letter never arrived.
 *
 * Pure helpers (params, failure codes, labels) so they can be tested without
 * a database. The SQL lives in queries.ts.
 *
 * `generation_jobs.error` holds a code, never user content (04 §4), written by
 * the backend's `failureCode()` (jobs.service.ts): `provider_timeout`,
 * `malformed_output`, `openai_http_429`, `persist_failed`, `stale_abandoned`,
 * `provider_error`, or `qa:<rule>,<rule>` when quality checks rejected it.
 * Per-step timing (LLM vs voice vs mix) isn't stored; only the total
 * `latency_ms` is.
 */

export type RawParams = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/**
 * Same cutoff as the backend's stale-job requeue (`STALE_RUNNING_MS` in
 * jobs.service.ts): an attempt running longer than this is abandoned.
 */
export const STUCK_AFTER_MINUTES = 5;

export const JOB_RANGES = ['24h', '7d', '30d'] as const;
export type JobRange = (typeof JOB_RANGES)[number];

export const JOB_RANGE_LABELS: Record<JobRange, string> = {
  '24h': 'Last 24 hours',
  '7d': 'Last 7 days',
  '30d': 'Last 30 days',
};

export const JOB_RANGE_HOURS: Record<JobRange, number> = {
  '24h': 24,
  '7d': 24 * 7,
  '30d': 24 * 30,
};

export const JOB_FILTERS = ['all', 'failed', 'stuck', 'in_flight', 'succeeded'] as const;
export type JobFilter = (typeof JOB_FILTERS)[number];

export const JOB_FILTER_LABELS: Record<JobFilter, string> = {
  all: 'All',
  failed: 'Failed',
  stuck: 'Stuck',
  in_flight: 'In progress',
  succeeded: 'Succeeded',
};

/** Over `generation_jobs` aliased `j`. Fixed fragments only. */
export const JOB_FILTER_SQL: Record<JobFilter, string> = {
  all: 'true',
  failed: `j.status in ('failed', 'qa_failed')`,
  stuck: `(j.status in ('running', 'retrying') and coalesce(j.started_at, j.created_at) < now() - interval '${STUCK_AFTER_MINUTES} minutes')
       or (j.status = 'queued' and j.created_at < now() - interval '${STUCK_AFTER_MINUTES} minutes')`,
  in_flight: `j.status in ('queued', 'running', 'retrying')`,
  succeeded: `j.status = 'succeeded'`,
};

/** The artifacts the pipeline makes (the `job_artifact` enum). */
export const JOB_ARTIFACTS = [
  'letter',
  'daily',
  'ondemand',
  'refine',
  'affirmation_daily',
  'affirmation_guided',
  'milestone',
  'winback',
] as const;
export type JobArtifact = (typeof JOB_ARTIFACTS)[number];

export const JOB_ARTIFACT_LABELS: Record<JobArtifact, string> = {
  letter: 'Letter',
  daily: 'Daily moment',
  ondemand: 'Manifest',
  refine: 'Refine',
  affirmation_daily: 'Daily affirmation',
  affirmation_guided: 'Guided affirmation',
  milestone: 'Milestone letter',
  winback: 'Win-back',
};

export function artifactLabel(artifact: string): string {
  return (JOB_ARTIFACT_LABELS as Record<string, string>)[artifact] ?? artifact.replaceAll('_', ' ');
}

export interface JobParams {
  range: JobRange;
  filter: JobFilter;
  artifact: JobArtifact | 'all';
  page: number;
}

function pageNumber(value: string | undefined): number {
  const n = Number(value);
  return Number.isSafeInteger(n) && n >= 1 && n <= 100_000 ? n : 1;
}

function oneOf<T extends string>(value: string | undefined, allowed: readonly T[], fallback: T): T {
  return value !== undefined && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : fallback;
}

export function parseJobParams(raw: RawParams): JobParams {
  return {
    range: oneOf(first(raw.range), JOB_RANGES, '7d'),
    filter: oneOf(first(raw.filter), JOB_FILTERS, 'all'),
    artifact: oneOf(first(raw.artifact), ['all', ...JOB_ARTIFACTS] as const, 'all'),
    page: pageNumber(first(raw.page)),
  };
}

/** The params as a URL query, defaults left out. */
export function jobUrlParams(p: JobParams): Record<string, string | undefined> {
  return {
    range: p.range === '7d' ? undefined : p.range,
    filter: p.filter === 'all' ? undefined : p.filter,
    artifact: p.artifact === 'all' ? undefined : p.artifact,
  };
}

/** The failure kind of an error code: `qa:tone,length` is `qa`, the rest are kinds already. */
export function errorKind(error: string | null): string | null {
  if (!error) return null;
  return error.startsWith('qa:') ? 'qa' : error;
}

/** The QA rules in a `qa:<rule>,<rule>` code, empty for any other code. */
export function qaRules(error: string | null): string[] {
  if (!error?.startsWith('qa:')) return [];
  return error
    .slice(3)
    .split(',')
    .map((rule) => rule.trim())
    .filter(Boolean);
}

export const ERROR_LABELS: Record<string, string> = {
  qa: 'Failed quality checks',
  provider_timeout: 'AI or voice provider timed out',
  malformed_output: 'AI returned unusable output',
  persist_failed: 'Saving the result failed',
  stale_abandoned: 'Stuck, given up after 5 minutes',
  provider_error: 'Provider error',
};

const VENDORS: Record<string, string> = {
  openai: 'OpenAI',
  elevenlabs: 'ElevenLabs',
  inworld: 'Inworld',
};

export function errorLabel(kind: string): string {
  if (ERROR_LABELS[kind]) return ERROR_LABELS[kind];
  const http = /^(openai|elevenlabs|inworld)_http_(\d{3})$/.exec(kind);
  if (http) return `${VENDORS[http[1]!]} HTTP ${http[2]}`;
  return kind.replaceAll('_', ' ');
}
