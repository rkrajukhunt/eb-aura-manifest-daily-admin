/**
 * Voice & storage page (#28, item 8): what voicing moments costs (from
 * `voice_usage`, written by the backend for every text-to-speech call) and how
 * much audio is stored (from the `audio` storage bucket). The LLM part of the
 * cost view is the AI usage page.
 *
 * Pure helpers so they can be tested without a database.
 */

export type RawParams = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export const COST_RANGES = ['7d', '30d', '90d'] as const;
export type CostRange = (typeof COST_RANGES)[number];

export const COST_RANGE_LABELS: Record<CostRange, string> = {
  '7d': 'Last 7 days',
  '30d': 'Last 30 days',
  '90d': 'Last 90 days',
};

export const COST_RANGE_DAYS: Record<CostRange, number> = { '7d': 7, '30d': 30, '90d': 90 };

export function parseCostParams(raw: RawParams): { range: CostRange } {
  const range = first(raw.range);
  return {
    range: (COST_RANGES as readonly string[]).includes(range ?? '') ? (range as CostRange) : '30d',
  };
}

const BYTE_UNITS = ['B', 'KB', 'MB', 'GB', 'TB'] as const;

/** 1536 → "1.5 KB". Binary units (1 KB = 1024 B), as storage dashboards show. */
export function formatBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes) || bytes < 0) return '—';
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < BYTE_UNITS.length - 1) {
    value /= 1024;
    unit += 1;
  }
  const digits = unit === 0 || value >= 100 ? 0 : value >= 10 ? 1 : 2;
  return `${value.toFixed(digits)} ${BYTE_UNITS[unit]}`;
}

/** Characters as people say them: 1234567 → "1.23M". */
export function formatChars(chars: number): string {
  if (chars >= 1_000_000) return `${(chars / 1_000_000).toFixed(2)}M`;
  if (chars >= 10_000) return `${Math.round(chars / 1000)}k`;
  if (chars >= 1000) return `${(chars / 1000).toFixed(1)}k`;
  return String(chars);
}

/** 3_725_000 ms → "62 min"; under a minute in seconds. */
export function formatAudioLength(ms: number): string {
  if (ms < 60_000) return `${Math.round(ms / 1000)} s`;
  const minutes = Math.round(ms / 60_000);
  if (minutes < 120) return `${minutes} min`;
  return `${(minutes / 60).toFixed(1)} h`;
}

export const PROVIDER_LABELS: Record<string, string> = {
  inworld: 'Inworld',
  elevenlabs: 'ElevenLabs',
  openai: 'OpenAI (fallback or chosen)',
  mock: 'Mock (no real voice)',
};

export function providerLabel(provider: string): string {
  return PROVIDER_LABELS[provider] ?? provider;
}
