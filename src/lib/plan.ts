/**
 * A user's plan as the admin should read it, derived from `subscription_state`
 * exactly the way the backend decides premium (`isPremium` in
 * subscriptions.service.ts): premium entitlement with no expiry, or an expiry
 * still in the future. The TS function and the SQL expression below must stay
 * in step — plan.test.ts checks the TS side.
 */
export type PlanStatus = 'premium' | 'trial' | 'lapsed' | 'free';

export const PLAN_STATUSES: readonly PlanStatus[] = ['premium', 'trial', 'lapsed', 'free'];

export const PLAN_LABELS: Record<PlanStatus, string> = {
  premium: 'Premium',
  trial: 'Trial',
  lapsed: 'Lapsed',
  free: 'Free',
};

export interface PlanInput {
  entitlement: string | null;
  period_type: string | null;
  expires_at: string | null;
  lapsed_at: string | null;
}

export function planStatus(row: PlanInput, now: number = Date.now()): PlanStatus {
  if (row.entitlement === 'premium') {
    const live = row.expires_at === null || Date.parse(row.expires_at) > now;
    if (live) return row.period_type === 'trial' ? 'trial' : 'premium';
    return 'lapsed';
  }
  return row.lapsed_at !== null ? 'lapsed' : 'free';
}

/** The same rule in SQL, over a `subscription_state` row aliased `s` (may be absent). */
export const PLAN_SQL = `case
    when s.entitlement = 'premium' and (s.expires_at is null or s.expires_at > now())
      then case when s.period_type = 'trial' then 'trial' else 'premium' end
    when s.entitlement = 'premium' or s.lapsed_at is not null then 'lapsed'
    else 'free'
  end`;
