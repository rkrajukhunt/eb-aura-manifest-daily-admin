/**
 * User Struggles page: the most common problems people bring to Aura, read
 * from their onboarding answers (the latest answer per person per screen).
 *
 * - "What usually gets in the way?" (a06-obstacle, several labels)
 * - "How's the last week or two actually been?" (a05-feeling, one key)
 * - Main goal: "Which one matters most right now?" (q-priority), or the first
 *   goal they picked (a04-goals) when that screen wasn't shown.
 *
 * Counts only, no free text. Test accounts and anonymous sessions are left
 * out, like the funnel. Pure helpers so they can be tested without a database;
 * the SQL lives in queries.ts.
 */

import { SCREENS } from './onboarding.ts';

export type RawParams = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export const STRUGGLE_RANGES = ['30d', '90d', 'all'] as const;
export type StruggleRange = (typeof STRUGGLE_RANGES)[number];

export const STRUGGLE_RANGE_LABELS: Record<StruggleRange, string> = {
  '30d': 'Signed up in the last 30 days',
  '90d': 'Signed up in the last 90 days',
  all: 'Everyone',
};

/** Days of sign-ups to include; null = no lower bound. */
export const STRUGGLE_RANGE_DAYS: Record<StruggleRange, number | null> = {
  '30d': 30,
  '90d': 90,
  all: null,
};

/** Sign-up weeks shown in the trend chart. */
export const TREND_WEEKS = 12;

export function parseStruggleParams(raw: RawParams): { range: StruggleRange } {
  const range = first(raw.range);
  return {
    range: (STRUGGLE_RANGES as readonly string[]).includes(range ?? '')
      ? (range as StruggleRange)
      : 'all',
  };
}

export type StruggleQuestion = 'obstacle' | 'feeling' | 'goal';

/** Mood keys, best to worst (the order the app shows them). */
export const FEELINGS = ['good', 'okay', 'updown', 'low', 'struggling'] as const;
/** "Up and down or worse": the stat tile. */
export const HARD_FEELINGS: readonly string[] = ['updown', 'low', 'struggling'];
/** "Low or struggling": the trend line. */
export const LOW_FEELINGS: readonly string[] = ['low', 'struggling'];

export function feelingLabel(key: string): string {
  return SCREENS['a05-feeling']?.labels?.[key] ?? key;
}

export interface AnswerCount {
  question: StruggleQuestion;
  value: string;
  users: number;
}

export interface RankedAnswer {
  value: string;
  users: number;
}

/** One question's answers, most common first, ties by name. */
export function ranked(counts: AnswerCount[], question: StruggleQuestion): RankedAnswer[] {
  return counts
    .filter((c) => c.question === question && c.value.trim() !== '' && c.users > 0)
    .map(({ value, users }) => ({ value, users }))
    .sort((a, b) => b.users - a.users || a.value.localeCompare(b.value));
}

/** Moods in the app's order; unknown keys after, most common first. */
export function feelingsInOrder(counts: AnswerCount[]): RankedAnswer[] {
  const rows = ranked(counts, 'feeling');
  const rank = (v: string) => {
    const i = (FEELINGS as readonly string[]).indexOf(v);
    return i === -1 ? FEELINGS.length : i;
  };
  return [...rows].sort((a, b) => rank(a.value) - rank(b.value));
}

/** How many people gave any of these answers (each person answers the mood once). */
export function sumUsers(rows: RankedAnswer[], values: readonly string[]): number {
  return rows.filter((r) => values.includes(r.value)).reduce((sum, r) => sum + r.users, 0);
}

export interface MatrixCell {
  obstacle: string;
  goal: string;
  users: number;
}

export interface Matrix {
  /** Obstacles, most common first. */
  rows: string[];
  /** Main goals, most common first. */
  columns: string[];
  /** cells[row][column] = people with that obstacle and that main goal. */
  cells: number[][];
  max: number;
}

/** Obstacle × main goal, both axes ordered by their totals. */
export function buildMatrix(input: MatrixCell[]): Matrix {
  const cells = input.filter((c) => c.users > 0 && c.obstacle.trim() && c.goal.trim());
  const order = (key: 'obstacle' | 'goal') => {
    const totals = new Map<string, number>();
    for (const c of cells) totals.set(c[key], (totals.get(c[key]) ?? 0) + c.users);
    return [...totals].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([k]) => k);
  };
  const rows = order('obstacle');
  const columns = order('goal');
  const grid = rows.map(() => columns.map(() => 0));
  for (const c of cells) grid[rows.indexOf(c.obstacle)]![columns.indexOf(c.goal)]! += c.users;
  return { rows, columns, cells: grid, max: Math.max(0, ...grid.flat()) };
}

export interface WeekCount {
  /** Monday of the sign-up week, YYYY-MM-DD (UTC). */
  week: string;
  /** People who answered the mood question. */
  answered: number;
  /** Of them, said Low or Really struggling. */
  low: number;
}

export interface TrendPoint extends WeekCount {
  /** Share in percent, rounded; null when nobody answered that week. */
  share: number | null;
}

function mondayOf(date: Date): Date {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d;
}

/** The last `weeks` sign-up weeks up to `now`, oldest first, empty weeks filled in. */
export function weeklyTrend(rows: WeekCount[], now: Date, weeks = TREND_WEEKS): TrendPoint[] {
  const byWeek = new Map(rows.map((r) => [r.week, r]));
  const last = mondayOf(now);
  const points: TrendPoint[] = [];
  for (let i = weeks - 1; i >= 0; i--) {
    const d = new Date(last);
    d.setUTCDate(d.getUTCDate() - i * 7);
    const week = d.toISOString().slice(0, 10);
    const row = byWeek.get(week);
    const answered = row?.answered ?? 0;
    const low = row?.low ?? 0;
    points.push({
      week,
      answered,
      low,
      share: answered > 0 ? Math.round((low / answered) * 100) : null,
    });
  }
  return points;
}
