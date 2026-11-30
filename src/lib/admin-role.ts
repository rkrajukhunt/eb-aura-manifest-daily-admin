/**
 * Who is an admin: a Clerk user whose public metadata says `role: "admin"`.
 * Pure (no Clerk or Next imports) so the proxy, the server and `node --test`
 * share it.
 */
export const ADMIN_ROLE = 'admin';

/** Reads `role` from Clerk public metadata (or session-token claims) safely. */
export function hasAdminRole(metadata: unknown): boolean {
  return (
    typeof metadata === 'object' &&
    metadata !== null &&
    (metadata as { role?: unknown }).role === ADMIN_ROLE
  );
}
