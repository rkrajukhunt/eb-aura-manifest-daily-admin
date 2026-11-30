/** Thrown for a non-2xx answer from /api/admin; carries the status for retries and messages. */
export class ApiError extends Error {
  readonly status: number;
  readonly problems: string[];

  constructor(status: number, message: string, problems: string[] = []) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.problems = problems;
  }
}

/** GETs one of our own /api/admin endpoints from the browser. */
export async function fetchJson<T>(path: string, params?: Record<string, unknown>): Promise<T> {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params ?? {})) {
    if (value === undefined || value === null || value === '' || value === false) continue;
    query.set(key, String(value));
  }
  const url = query.size ? `${path}?${query}` : path;
  const response = await fetch(url, { credentials: 'same-origin', cache: 'no-store' });
  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as {
      error?: string;
      problems?: string[];
    };
    // Signed out mid-session (expired, revoked): a full reload through Clerk's sign-in.
    if (response.status === 401 && typeof window !== 'undefined') {
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign(`/sign-in?redirect_url=${encodeURIComponent(window.location.href)}`);
    }
    throw new ApiError(response.status, body.error ?? response.statusText, body.problems);
  }
  return (await response.json()) as T;
}
