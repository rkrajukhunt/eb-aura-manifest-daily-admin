/**
 * A user's plan as the admin should read it, derived from `subscription_state`
 * exactly the way the backend decides premium (`isPremium` in
 * subscriptions.service.ts): premium entitlement with no expiry, or an expiry
 * still in the future. The TS function and the SQL expression below must stay
 * in step — params.test.ts checks the TS side.
 *
 * `test` comes first and takes everyone who is not a customer (#14): a store
 * sandbox purchase (Apple App Review, TestFlight, Google Play license testers —
 * `is_sandbox`) or an account listed in `internal_accounts`. Those people still
 * have premium in the app; they are only kept out of Premium, Trial and Lapsed,
 * so those numbers count real customers.
 */
export type PlanStatus = 'premium' | 'trial' | 'lapsed' | 'free' | 'test';

export const PLAN_STATUSES: readonly PlanStatus[] = ['premium', 'trial', 'lapsed', 'free', 'test'];

export const PLAN_LABELS: Record<PlanStatus, string> = {
  premium: 'Premium',
  trial: 'Trial',
  lapsed: 'Lapsed',
  free: 'Free',
  test: 'Test',
};

export interface PlanInput {
  entitlement: string | null;
  period_type: string | null;
  expires_at: string | null;
  lapsed_at: string | null;
  /** A store sandbox / test purchase (#14). */
  is_sandbox?: boolean | null;
  /** Listed in `internal_accounts` (#14). */
  is_internal?: boolean | null;
}

export function planStatus(row: PlanInput, now: number = Date.now()): PlanStatus {
  if (row.is_sandbox || row.is_internal) return 'test';
  if (row.entitlement === 'premium') {
    const live = row.expires_at === null || Date.parse(row.expires_at) > now;
    if (live) return row.period_type === 'trial' ? 'trial' : 'premium';
    return 'lapsed';
  }
  return row.lapsed_at !== null ? 'lapsed' : 'free';
}

/** The same rule in SQL, over a `subscription_state` row aliased `s` (may be absent). */
export const PLAN_SQL = `case
    when s.is_sandbox
      or exists (select 1 from public.internal_accounts ia where ia.user_id = s.user_id)
      then 'test'
    when s.entitlement = 'premium' and (s.expires_at is null or s.expires_at > now())
      then case when s.period_type = 'trial' then 'trial' else 'premium' end
    when s.entitlement = 'premium' or s.lapsed_at is not null then 'lapsed'
    else 'free'
  end`;
