/**
 * How a raw `onboarding_answers` row reads to a human.
 *
 * The app stores some answers as keys (mood, lexicon, belief, calibration,
 * ritual time, consent) and some as the label she tapped (goals, obstacle,
 * context). This maps both back to the wording she saw, mirroring
 * apps/mobile/src/copy/onboarding.ts and features/onboarding/flow.ts. It is a
 * copy on purpose: the dashboard does not import the app. An id or key that is
 * not listed here still shows its raw value, so a new screen never disappears.
 */

export interface ScreenInfo {
  /** Step label in the v5/v6 flow, or "Legacy" for retired screens. */
  step: string;
  question: string;
  /** Key → the label she saw. */
  labels?: Record<string, string>;
}

/** v5/v6 order (flow.ts SCREEN_ORDER), answer-carrying screens only. */
export const SCREENS: Record<string, ScreenInfo> = {
  'a04-goals': { step: 'Q1', question: 'What do you most want to bring into your life?' },
  'q-priority': { step: 'Q2', question: 'Which one matters most right now, honestly?' },
  'q-context': { step: 'Q3', question: 'Context for the main goal' },
  's03-name': { step: 'Q4', question: 'What should I call you?' },
  'q-pronoun': {
    step: 'Q4',
    question: 'Pronoun',
    labels: { she: 'she/her', he: 'he/him', they: 'they/them' },
  },
  // 2026-12-07: where she heard about Aura, the self-reported install source.
  'q-heard-from': {
    step: 'Heard from',
    question: 'How did you find Aura?',
    labels: {
      instagram: 'Instagram',
      facebook: 'Facebook',
      tiktok: 'TikTok',
      youtube: 'YouTube',
      google: 'Google search',
      app_store: 'Browsing the App Store or Play Store',
      friend: 'A friend or family',
      other: 'Somewhere else',
    },
  },
  'a05-feeling': {
    step: 'Q5',
    question: 'How’s the last week or two actually been?',
    labels: {
      good: 'Good',
      okay: 'Okay',
      updown: 'Up and down',
      low: 'Low',
      struggling: 'I’ve been really struggling',
    },
  },
  'a06-obstacle': { step: 'Q6', question: 'What usually gets in the way?' },
  'q-lexicon': {
    step: 'Q7',
    question: 'What kind of language actually lands for you?',
    labels: {
      universe: 'The universe & energy',
      neuro: 'Neuroscience & mindset',
      faith: 'Faith',
      practical: 'Just practical',
      mix: 'A mix',
    },
  },
  'q-offlimits': { step: 'Q8', question: 'Anything you’d rather I stayed away from?' },
  'q-belief': {
    step: 'Q9',
    question: 'Which of these could you actually say out loud and mean it?',
    labels: {
      identity: 'I am a magnet for everything I want.',
      process: 'I’m learning to trust myself with this.',
      practical: 'I take one clear step, most days.',
    },
  },
  'q-calibration': {
    step: 'Q10',
    question: 'When you read “I am confident,” what happens?',
    labels: { true: 'That’s true', want: 'I want it to be true', fake: 'It feels fake' },
  },
  'a08-ritual-time': {
    step: 'Q11',
    question: 'When will you take your three minutes?',
    labels: {
      morning: 'Morning',
      lunch: 'Midday',
      evening: 'Evening',
      'before-bed': 'Before bed',
    },
  },
  'v-gratitude': { step: 'Gratitude', question: 'Name one thing you’re grateful for.' },
  // v6 (2026-11-30): optional, behind the `onboarding-voice-step` flag. The answer
  // is a catalog voice key; absent for everyone the flag was off for.
  'q-voice': { step: 'Voice choice', question: 'Which voice should read to you?' },
  'v-consent': {
    step: 'Consent',
    question: 'How Aura writes your personal practice',
    labels: { model: 'Yes, write my custom week (AI)', library: 'No, use the pre-written library' },
  },
  // Retired v1–v4 screens: older accounts still have these answers.
  's04-self-description': { step: 'Legacy', question: 'Describe yourself' },
  's05-work-feeling': { step: 'Legacy', question: 'How does your work feel?' },
  's06-values': { step: 'Legacy', question: 'Values' },
  's07-dream-home': { step: 'Legacy', question: 'Dream home' },
  's08-dream-city': { step: 'Legacy', question: 'Dream city' },
  's09-people': { step: 'Legacy', question: 'People in your life' },
  's10-struggle': { step: 'Legacy', question: 'What are you struggling with?' },
  's11-arrival-time': { step: 'Legacy', question: 'Arrival time' },
};

const ORDER = Object.keys(SCREENS);

/** Flow order first, unknown ids after, alphabetically. */
export function screenRank(screenId: string): number {
  const i = ORDER.indexOf(screenId);
  return i === -1 ? ORDER.length : i;
}

export function screenInfo(screenId: string): ScreenInfo {
  return SCREENS[screenId] ?? { step: '—', question: screenId };
}

export type FormattedAnswer =
  | { kind: 'text'; text: string }
  | { kind: 'chips'; items: string[] }
  | { kind: 'groups'; groups: { label: string; items: string[] }[] }
  | { kind: 'none' };

function label(screenId: string, value: string): string {
  return SCREENS[screenId]?.labels?.[value] ?? value;
}

function scalar(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return JSON.stringify(value);
}

/** Turns a stored answer into something the page can render as-is. */
export function formatAnswer(screenId: string, answer: unknown): FormattedAnswer {
  if (answer === null || answer === undefined || answer === '') return { kind: 'none' };

  if (screenId === 'q-offlimits' && typeof answer === 'object' && !Array.isArray(answer)) {
    const { words, topics } = answer as { words?: unknown; topics?: unknown };
    const list = (v: unknown) => (Array.isArray(v) ? v.map(scalar).filter(Boolean) : []);
    const groups = [
      { label: 'Words', items: list(words) },
      { label: 'Topics', items: list(topics) },
    ].filter((g) => g.items.length > 0);
    return groups.length > 0 ? { kind: 'groups', groups } : { kind: 'text', text: 'Nothing' };
  }

  if (screenId === 'a08-ritual-time' && typeof answer === 'object' && !Array.isArray(answer)) {
    const { key, time } = answer as { key?: unknown; time?: unknown };
    const window = typeof key === 'string' ? label(screenId, key) : '';
    return { kind: 'text', text: [window, scalar(time)].filter(Boolean).join(' · ') };
  }

  if (Array.isArray(answer)) {
    const items = answer.map((item) => {
      // s09-people: { name, descriptor }
      if (item && typeof item === 'object' && 'name' in item) {
        const { name, descriptor } = item as { name?: unknown; descriptor?: unknown };
        return [scalar(name), scalar(descriptor)].filter(Boolean).join(' — ');
      }
      return typeof item === 'string' ? label(screenId, item) : scalar(item);
    });
    return { kind: 'chips', items: items.filter(Boolean) };
  }

  if (typeof answer === 'object') {
    const groups = Object.entries(answer as Record<string, unknown>).map(([k, v]) => ({
      label: k,
      items: Array.isArray(v) ? v.map(scalar) : [scalar(v)],
    }));
    return { kind: 'groups', groups };
  }

  return { kind: 'text', text: label(screenId, scalar(answer)) };
}

export interface AnswerRow {
  screen_id: string;
  answer: unknown;
  skipped: boolean;
  created_at: string;
}

export interface AnswerHistory {
  screenId: string;
  latest: AnswerRow;
  /** Older answers to the same screen, newest first (she went back and edited). */
  earlier: AnswerRow[];
}

/** One entry per screen, latest answer on top, in the order she met them. */
export function groupAnswers(rows: AnswerRow[]): AnswerHistory[] {
  const byScreen = new Map<string, AnswerRow[]>();
  for (const row of rows) {
    const list = byScreen.get(row.screen_id) ?? [];
    list.push(row);
    byScreen.set(row.screen_id, list);
  }
  return [...byScreen.entries()]
    .map(([screenId, list]) => {
      const sorted = [...list].sort((a, b) => b.created_at.localeCompare(a.created_at));
      return { screenId, latest: sorted[0]!, earlier: sorted.slice(1) };
    })
    .sort(
      (a, b) =>
        screenRank(a.screenId) - screenRank(b.screenId) || a.screenId.localeCompare(b.screenId),
    );
}
