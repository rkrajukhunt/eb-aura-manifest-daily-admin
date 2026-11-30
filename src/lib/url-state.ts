/**
 * Pure helpers behind the list pages' URL state (useListParams, pageQuery).
 * No React or Next imports, so `node --test` can run them.
 */

type RawSearchParams = Record<string, string | string[] | undefined>;
type UrlValue = string | number | boolean | null | undefined;

/**
 * The URL changes for one filter update: `''` and `undefined` remove a key,
 * and any change goes back to page 1 unless it sets `page` itself (only for
 * pages that own a `page` key).
 */
export function listParamChanges<K extends string>(
  keys: readonly K[],
  changes: Partial<Record<K, string | null | undefined>>,
): Partial<Record<K, string | null>> {
  const next: Partial<Record<K, string | null>> = {};
  if ((keys as readonly string[]).includes('page') && !('page' in changes)) {
    next['page' as K] = null;
  }
  for (const [key, value] of Object.entries(changes) as [K, string | null | undefined][]) {
    next[key] = value === '' || value === undefined ? null : value;
  }
  return next;
}

/** `null` when `value` is the default, so the URL stays clean. */
export function unlessDefault<V extends string>(value: V, fallback: V): V | null {
  return value === fallback ? null : value;
}

/**
 * Parsed params → URL params, for pages whose param names match their URL
 * keys (`range`, `segment`, `page`, …): anything equal to what the parser
 * returns for an empty URL is left out.
 */
export function urlWithoutDefaults<P extends object>(
  parse: (raw: RawSearchParams) => P,
): (params: P) => Record<string, UrlValue> {
  const defaults = parse({}) as Record<string, unknown>;
  return (params) =>
    Object.fromEntries(
      Object.entries(params as Record<string, UrlValue>).filter(
        ([key, value]) => value !== defaults[key],
      ),
    );
}
