/**
 * Which server cache groups (lib/cache.ts key prefixes) feed each page query
 * (src/queries, by the first part of its query key). Refresh on a page clears
 * exactly these, so the next read of that page goes to the database and every
 * other page keeps serving its cached data.
 */
export const REFRESH_GROUPS = {
  overview: [
    'overview',
    'device-breakdown',
    'ai-cost-summary',
    'install-countries',
    'user-sources',
    'link-clicks',
  ],
  activity: ['feed'],
  users: ['users'],
  user: ['user', 'user-ai', 'user-voice'],
  'user-data': ['user-data'],
  // Not cached: every read asks the stores again.
  'refund-quotes': [],
  subscriptions: ['subscriptions'],
  jobs: ['jobs'],
  'razorpay-failures': ['razorpay-failures'],
  funnel: ['funnel'],
  quality: ['quality'],
  ratings: ['ratings'],
  feedback: ['feedback'],
  struggles: ['struggles'],
  costs: ['costs'],
  profit: ['profit'],
  notifications: ['notifications'],
  messages: ['messages'],
  'ai-usage': ['ai-usage', 'tts-usage'],
  // Tickets are never cached; only the website's inbox is.
  support: ['web-support'],
  'support-ticket': [],
  ads: ['ads'],
  'app-config': ['app-config', 'app-switches'],
  'test-users': ['admin-actions'],
} as const satisfies Record<string, readonly string[]>;

export type RefreshName = keyof typeof REFRESH_GROUPS;

/** The cache groups behind these query names; unknown names are ignored. */
export function groupsFor(names: readonly unknown[]): string[] {
  const groups = new Set<string>();
  for (const name of names) {
    if (typeof name !== 'string' || !Object.hasOwn(REFRESH_GROUPS, name)) continue;
    for (const group of REFRESH_GROUPS[name as RefreshName]) groups.add(group);
  }
  return [...groups];
}
